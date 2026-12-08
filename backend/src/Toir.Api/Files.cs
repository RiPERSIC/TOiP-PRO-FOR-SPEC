using System.Globalization;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using ClosedXML.Excel;
using CsvHelper;
using CsvHelper.Configuration;
using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;

namespace Toir.Api;

public static class Files
{
    public static void Map(Api api, RouteGroupBuilder g, AppSettings settings)
    {
        api.Map(g, "POST", "/export/report", c => Export(c, settings), status: 201, idempotent: true);
        api.Map(g, "GET", "/export/file/{token}", async c =>
        {
            var token = c.Http.Request.RouteValues["token"]!.ToString()!;
            if (token.Length > 100)
                throw new ApiError(404, "Ссылка недействительна или истекла");
            var file = await c.Db.One("SELECT * FROM export_files WHERE token_hash=$1 AND expires_at>now()", Json.Hash(token)) ?? throw new ApiError(404, "Ссылка недействительна или истекла");
            return Results.File((byte[])file["content"]!, file.Str("media_type"), file.Str("filename"));
        }, anonymous: true);
        api.Map(g, "POST", "/import/{entity}", Import);
    }
    public static async Task<object?> Export(Call c, AppSettings settings)
    {
        c.Body.Allowed("type format from to workshopId entityId");
        var kind = c.Body.Enum("type", "requests downtime materials schedule brigades equipment work_order workshop");
        var format = c.Body.Enum("format", "pdf csv xlsx");
        var overrides = new Dictionary<string, string?> { ["period"] = "year" };
        foreach (var key in new[] { "from", "to", "workshopId" })
        if (c.Body.Text(key) is string v)
            overrides[key] = v;
        var original = c.Http.Request.QueryString;
        var query = Microsoft.AspNetCore.WebUtilities.QueryHelpers.AddQueryString("", overrides);
        c.Http.Request.QueryString = new QueryString(query);
        List<Dictionary<string, object?>> rows;
        try
        {
            var (a, b) = Analytics.Period(c, "year");
            var workshop = c.Body.Text("workshopId", false, 80);
            if (workshop is not null)
            {
                if (await c.Db.One("SELECT id FROM workshops WHERE id=$1", workshop) is null)
                    throw new ApiError(400, "Цех не найден");
                if (c.User.Str("role") == "master" && workshop != c.User.Str("workshop_id"))
                    throw new ApiError(403, "Чужой цех");
            }
            if (kind is "equipment" or "work_order")
            {
                var id = c.Body.Text("entityId", true, 80)!;
                rows = [kind == "equipment" ? Wire.Of(await Domain.Equipment(c, id), "equipment") : await Domain.OrderWire(c, (await Domain.Order(c, id)).Str("id"))];
            }
            else if (kind == "workshop")
            {
                if (c.User.Str("role") == "brigade_member")
                    throw new ApiError(403, "Сводный отчёт недоступен бригаде");
                workshop ??= c.User.Str("workshop_id");
                if (workshop.Length == 0)
                    throw new ApiError(400, "workshopId обязателен");
                var r = await c.Db.One("CALL workshop_report($1,$2,$3,NULL)", workshop, a, b);
                rows = [NodeRows(JsonNode.Parse(r!.Str("result")))];
            }
            else if (kind == "materials" || kind == "brigades")
                rows = AsRows(kind == "materials" ? await Analytics.Materials(c) : await Analytics.Brigades(c));
            else if (kind == "schedule")
                rows = (await Analytics.Load(c)).Schedules.Where(x => BoundaryDay(x.Day("planned_date")) >= a && BoundaryDay(x.Day("planned_date")) < b).Select(x => Wire.Of(x, "schedule")).ToList();
            else
            {
                var data = await Analytics.Load(c);
                if (kind == "requests")
                    rows = data.Orders.Where(x => Analytics.Inside(x.Time("created_at"), a, b)).Select(x => Wire.Of(x, "order")).ToList();
                else
                    rows = data.Equipment.Select(e => new Dictionary<string, object?>
                    {
                        ["equipmentId"] = e["id"],
                        ["equipmentName"] = e["name"],
                        ["workshopId"] = e["workshop_id"],
                        ["hours"] = Math.Round(Analytics.Merged(data.Orders.Where(w => w.Str("equipment_id") == e.Str("id") && w.Time("actual_start") is not null).Select(w => (Analytics.Max(w.Time("actual_start")!.Value, a), Analytics.Min(w.Time("actual_end") ?? Json.Now, b)))), 3)
                    }).Where(x => (double)x["hours"]! > 0).ToList();
            }
        }
        finally { c.Http.Request.QueryString = original; }
        if (rows.Count > 5000)
            throw new ApiError(400, "Экспорт ограничен 5000 строками; уменьшите период");
        var (bytes, mime) = Render(rows, format, kind, settings);
        var token = Convert.ToHexString(RandomNumberGenerator.GetBytes(32)).ToLowerInvariant();
        var expires = Json.Now.AddSeconds(15);
        var filename = kind + "_" + Json.Today.ToString("yyyy-MM-dd") + "." + format;
        await c.Db.Insert("export_files", new Row { ["owner_id"] = c.User["id"], ["token_hash"] = Json.Hash(token), ["content"] = bytes, ["filename"] = filename, ["media_type"] = mime, ["expires_at"] = expires });
        var prefix = c.Http.Request.Path.Value!.Split("/export/report")[0];
        return new
        {
            url = prefix + "/export/file/" + token,
            expiresAt = expires,
            filename,
            mimeType = mime,
            size = bytes.Length,
            downloadMode = "binary",
            ownerId = c.User["id"]
        };
    }
    private static DateTime BoundaryDay(DateOnly day) => Analytics.Boundary(day.ToString("yyyy-MM-dd"));
    private static Dictionary<string, object?> NodeRows(JsonNode? n) => n!.AsObject().ToDictionary(x => x.Key, x => (object?)x.Value?.DeepClone());
    private static List<Dictionary<string, object?>> AsRows(object? o) => JsonSerializer.SerializeToNode(o, Json.Options)!.AsArray().Select(NodeRows).ToList();
    private static string Text(object? o) => o switch { null => "", DateTime d => d.ToString("O"), DateOnly d => d.ToString("yyyy-MM-dd"), JsonValue v when v.GetValueKind() == JsonValueKind.String => v.GetValue<string>(), JsonNode n => n.ToJsonString(), System.Collections.IEnumerable when o is not string => JsonSerializer.Serialize(o, Json.Options), _ => Convert.ToString(o, CultureInfo.InvariantCulture) ?? "" };
    private static string Safe(object? value)
    {
        var text = Text(value);
        return text.Length > 0 && "=+-@\t\r\n".Contains(text[0]) ? "'" + text : text;
    }
    public static (byte[], string) Render(List<Dictionary<string, object?>> rows, string format, string title, AppSettings settings)
    {
        var cols = rows.SelectMany(x => x.Keys).Distinct().ToArray();
        if (cols.Length == 0)
            cols = ["Результат"];
        if (format == "csv")
        {
            using var writer = new StringWriter(CultureInfo.InvariantCulture);
            using (var csv = new CsvWriter(writer, new CsvConfiguration(CultureInfo.InvariantCulture) { Delimiter = ";", NewLine = "\r\n" }))
            {
                foreach (var col in cols)
                    csv.WriteField(col);
                csv.NextRecord();
                foreach (var row in rows)
                {
                    foreach (var col in cols)
                        csv.WriteField(Safe(row.GetValueOrDefault(col)));
                    csv.NextRecord();
                }
            }
            return (Encoding.UTF8.GetPreamble().Concat(Encoding.UTF8.GetBytes(writer.ToString())).ToArray(), "text/csv; charset=utf-8");
        }
        if (format == "xlsx")
        {
            using var wb = new XLWorkbook();
            var ws = wb.AddWorksheet("Отчёт");
            for (var i = 0; i < cols.Length; i++)
                ws.Cell(1, i + 1).Value = cols[i];
            for (var i = 0; i < rows.Count; i++)
            for (var j = 0; j < cols.Length; j++)
            {
                var v = rows[i].GetValueOrDefault(cols[j]);
                if (v is decimal dec)
                    ws.Cell(i + 2, j + 1).Value = (double)dec;
                else if (v is int or long or double)
                    ws.Cell(i + 2, j + 1).Value = Convert.ToDouble(v);
                else
                    ws.Cell(i + 2, j + 1).Value = Safe(v);
            }
            ws.Row(1).Style.Fill.BackgroundColor = XLColor.FromHtml("183B56");
            ws.Row(1).Style.Font.FontColor = XLColor.White;
            ws.Row(1).Style.Font.Bold = true;
            ws.Columns().Width = 24;
            ws.SheetView.FreezeRows(1);
            ws.RangeUsed()?.SetAutoFilter();
            using var stream = new MemoryStream();
            wb.SaveAs(stream);
            return (stream.ToArray(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        }
        QuestPDF.Settings.License = LicenseType.Community;
        var document = Document.Create(container => container.Page(page =>
        {
            page.Size(PageSizes.A4.Landscape());
            page.Margin(24);
            page.DefaultTextStyle(x => x.FontFamily("Noto Sans").FontSize(8));
            page.Header().PaddingBottom(12).Text("ТОиР-Проф — " + title).FontSize(16);
            page.Content().Column(column =>
            {
                var groups = cols.Length <= 6 ? [cols] : Enumerable.Range(0, (cols.Length - 1 + 4) / 5).Select(i => new[] { cols[0] }.Concat(cols.Skip(1 + i * 5).Take(5)).ToArray()).ToArray();
                foreach (var group in groups)
                    column.Item().PaddingBottom(12).Table(table =>
                    {
                        table.ColumnsDefinition(def => { foreach (var _ in group) def.RelativeColumn(); });
                        table.Header(header => { foreach (var col in group) header.Cell().Background("#DDE8F0").Padding(4).Text(col); });
                        foreach (var row in rows)
                        foreach (var col in group)
                        {
                            var text = Text(row.GetValueOrDefault(col));
                            table.Cell().BorderBottom(.3f).BorderColor("#DDDDDD").Padding(4).Text(text.Length > 3000 ? text[..3000] : text);
                        }
                        if (rows.Count == 0)
                        foreach (var _ in group)
                            table.Cell().Padding(4).Text("Нет данных");
                    });
            });
            page.Footer().AlignRight().Text(x => x.CurrentPageNumber());
        }));
        return (document.GeneratePdf(), "application/pdf");
    }
    public static void RegisterFont(AppSettings s)
    {
        using var font = File.OpenRead(Path.Combine(s.Root, "assets", "NotoSans-Regular.ttf"));
        QuestPDF.Drawing.FontManager.RegisterFontFromStream(font);
    }
    private static async Task<object?> Import(Call c)
    {
        c.Require("admin", "engineer");
        var entity = c.Http.Request.RouteValues["entity"]!.ToString();
        if (entity is not ("equipment" or "materials"))
            throw new ApiError(400, "Импорт: equipment или materials");
        if (!c.Http.Request.HasFormContentType)
            throw new ApiError(400, "Ожидается multipart/form-data");
        var form = await c.Http.Request.ReadFormAsync();
        var file = form.Files.GetFile("file") ?? throw new ApiError(400, "Необходимо поле file");
        if (file.Length > 5 * 1024 * 1024)
            throw new ApiError(400, "Файл не более 5 МБ");
        using var data = new MemoryStream();
        await file.CopyToAsync(data);
        data.Position = 0;
        var rows = ReadRows(data, Path.GetExtension(file.FileName).ToLowerInvariant());
        if (rows.Count is < 1 or > 1000)
            throw new ApiError(400, "Нужно от 1 до 1000 строк данных");
        var errors = new List<object>();
        var ids = new List<string>();
        var line = 1;
        foreach (var b in rows)
        {
            line++;
            await c.Db.Query("SAVEPOINT import_row");
            try
            {
                var input = new JsonObject();
                foreach (var (key, value) in b)
                    if (new[] { "quantity", "minQuantity", "price", "periodicityDays", "durationHours", "runningHours" }.Contains(key))
                        input[key] = decimal.TryParse(value, NumberStyles.Number, CultureInfo.InvariantCulture, out var number) ? JsonValue.Create(number) : JsonValue.Create(value);
                    else
                        input[key] = value;
                var d = entity == "equipment" ? Catalogs.EquipmentData(input) : Catalogs.MaterialData(input);
                if (entity == "equipment")
                {
                    d["created_by"] = c.User["id"];
                    d["updated_by"] = c.User["id"];
                }
                ids.Add((await c.Db.Insert(entity!, d)).Str("id"));
                await c.Db.Query("RELEASE SAVEPOINT import_row");
            }
            catch (Exception e) when (e is ApiError or Npgsql.PostgresException)
            {
                await c.Db.Query("ROLLBACK TO SAVEPOINT import_row");
                await c.Db.Query("RELEASE SAVEPOINT import_row");
                errors.Add(new
                {
                    row = line,
                    message = e is ApiError a ? a.Message : "Дубликат, неизвестная ссылка или нарушение правила данных"
                });
            }
        }
        if (errors.Count > 0)
            throw new ApiError(400, "Импорт отменён целиком: исправьте строки", errors);
        return new
        {
            imported = ids.Count,
            ids,
            errors
        };
    }
    private static List<Dictionary<string, string>> ReadRows(MemoryStream data, string extension)
    {
        var lines = new List<string[]>();
        try
        {
            if (extension == ".xlsx")
            {
                using (var zip = new ZipArchive(data, ZipArchiveMode.Read, true))
                if (zip.Entries.Count > 5000 || zip.Entries.Sum(x => x.Length) > 30 * 1024 * 1024)
                    throw new ApiError(400, "Слишком большой распакованный XLSX");
                data.Position = 0;
                using var wb = new XLWorkbook(data);
                var ws = wb.Worksheets.First();
                var height = ws.LastRowUsed()?.RowNumber() ?? 0;
                var width = ws.LastColumnUsed()?.ColumnNumber() ?? 0;
                if (height > 1001 || width > 25)
                    throw new ApiError(400, "Максимум 1000 строк, 25 колонок");
                for (var i = 1; i <= height; i++)
                {
                    var line = new string[width];
                    for (var j = 1; j <= width; j++)
                    {
                        var cell = ws.Cell(i, j);
                        if (cell.HasFormula)
                            throw new ApiError(400, "Формулы в XLSX не допускаются");
                        line[j - 1] = cell.DataType == XLDataType.DateTime ? cell.GetDateTime().ToString("yyyy-MM-dd") : cell.GetFormattedString(CultureInfo.InvariantCulture);
                    }
                    lines.Add(line);
                }
            }
            else if (extension == ".csv")
            {
                using var reader = new StreamReader(data, new UTF8Encoding(false, true), detectEncodingFromByteOrderMarks: true, leaveOpen: true);
                using var csv = new CsvReader(reader, new CsvConfiguration(CultureInfo.InvariantCulture) { DetectDelimiter = true, DetectDelimiterValues = [";", ","], HasHeaderRecord = false });
                while (csv.Read())
                {
                    if (lines.Count > 1001)
                        throw new ApiError(400, "Максимум 1000 строк");
                    lines.Add(csv.Parser.Record!);
                }
            }
            else
                throw new ApiError(400, "Поддерживаются только .xlsx и .csv");
        }
        catch (Exception e) when (e is InvalidDataException or FormatException or CsvHelperException or DecoderFallbackException) { throw new ApiError(400, "Некорректный файл импорта"); }
        if (lines.Count < 2 || lines[0].Length > 25)
            throw new ApiError(400, "Некорректное количество строк или колонок");
        var headers = lines[0].Select(x => x.Trim().TrimStart('\ufeff')).ToArray();
        if (headers.Any(string.IsNullOrEmpty) || headers.Distinct().Count() != headers.Length)
            throw new ApiError(400, "Пустые или повторяющиеся заголовки");
        return lines.Skip(1).Where(x => x.Any(v => !string.IsNullOrEmpty(v))).Select(line => headers.Select((h, i) => (h, value: i < line.Length ? line[i] : "")).Where(x => !string.IsNullOrEmpty(x.value)).ToDictionary(x => x.h, x => x.value)).ToList();
    }
}
