using System.Runtime.InteropServices;
using System.Text.Json;
using Toir.Prof.Desktop.Models;

namespace Toir.Prof.Desktop.Services;

public sealed record SavedSession(string BaseUrl, LoginResult Result);

/// <summary>
/// Хранит сессию для «Запомнить меня». На Windows данные шифруются DPAPI
/// (CryptProtectData, область CurrentUser). Пароль не сохраняется.
/// </summary>
public sealed class TokenStore
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    private readonly string _path;

    public TokenStore(string? path = null)
    {
        _path = path ?? Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "ToirProf",
            "session.bin");
    }

    public string FilePath => _path;

    public bool HasSession => File.Exists(_path);

    public bool Save(string baseUrl, LoginResult result)
    {
        try
        {
            var directory = Path.GetDirectoryName(_path);
            if (!string.IsNullOrEmpty(directory))
                Directory.CreateDirectory(directory);
            var json = JsonSerializer.SerializeToUtf8Bytes(new SavedSession(baseUrl, result), JsonOptions);
            File.WriteAllBytes(_path, Protect(json));
            return true;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException)
        {
            DesktopLog.Warn("Не удалось сохранить сессию", ex);
            return false;
        }
    }

    public SavedSession? Load()
    {
        try
        {
            if (!File.Exists(_path))
                return null;
            var data = Unprotect(File.ReadAllBytes(_path));
            var session = JsonSerializer.Deserialize<SavedSession>(data, JsonOptions);
            if (session is null ||
                string.IsNullOrWhiteSpace(session.BaseUrl) ||
                string.IsNullOrWhiteSpace(session.Result.RefreshToken) ||
                session.Result.User is null)
            {
                Clear();
                return null;
            }
            return session;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException or InvalidOperationException)
        {
            DesktopLog.Warn("Не удалось прочитать сохранённую сессию", ex);
            Clear();
            return null;
        }
    }

    public void Clear()
    {
        try
        {
            if (File.Exists(_path))
                File.Delete(_path);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            DesktopLog.Warn("Не удалось удалить сохранённую сессию", ex);
        }
    }

    private static byte[] Protect(byte[] data)
    {
        if (!OperatingSystem.IsWindows())
            return data;
        return Dpapi.Protect(data) ?? throw new InvalidOperationException("DPAPI недоступен");
    }

    private static byte[] Unprotect(byte[] data)
    {
        if (!OperatingSystem.IsWindows())
            return data;
        return Dpapi.Unprotect(data) ?? throw new InvalidOperationException("DPAPI не смог расшифровать данные");
    }

    /// <summary>Минимальная обёртка над DPAPI без внешней NuGet-зависимости.</summary>
    private static class Dpapi
    {
        private const int CryptProtectUiForbidden = 0x1;

        [StructLayout(LayoutKind.Sequential)]
        private struct DataBlob
        {
            public int Size;
            public IntPtr Data;
        }

        [DllImport("crypt32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool CryptProtectData(
            ref DataBlob dataIn,
            string? description,
            IntPtr optionalEntropy,
            IntPtr reserved,
            IntPtr promptStruct,
            int flags,
            out DataBlob dataOut);

        [DllImport("crypt32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool CryptUnprotectData(
            ref DataBlob dataIn,
            IntPtr description,
            IntPtr optionalEntropy,
            IntPtr reserved,
            IntPtr promptStruct,
            int flags,
            out DataBlob dataOut);

        [DllImport("kernel32.dll")]
        private static extern IntPtr LocalFree(IntPtr memory);

        public static byte[]? Protect(byte[] raw)
        {
            if (raw.Length == 0)
                return [];

            var input = new DataBlob { Size = raw.Length, Data = Marshal.AllocHGlobal(raw.Length) };
            try
            {
                Marshal.Copy(raw, 0, input.Data, raw.Length);
                if (!CryptProtectData(ref input, "ToirProf session", IntPtr.Zero, IntPtr.Zero, IntPtr.Zero,
                        CryptProtectUiForbidden, out var output))
                {
                    DesktopLog.Warn($"DPAPI вернул ошибку {Marshal.GetLastWin32Error()}");
                    return null;
                }
                return ReadAndFree(output);
            }
            finally
            {
                Marshal.FreeHGlobal(input.Data);
            }
        }

        public static byte[]? Unprotect(byte[] protectedData)
        {
            if (protectedData.Length == 0)
                return [];

            var input = new DataBlob { Size = protectedData.Length, Data = Marshal.AllocHGlobal(protectedData.Length) };
            try
            {
                Marshal.Copy(protectedData, 0, input.Data, protectedData.Length);
                if (!CryptUnprotectData(ref input, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero,
                        CryptProtectUiForbidden, out var output))
                {
                    DesktopLog.Warn($"DPAPI вернул ошибку {Marshal.GetLastWin32Error()}");
                    return null;
                }
                return ReadAndFree(output);
            }
            finally
            {
                Marshal.FreeHGlobal(input.Data);
            }
        }

        private static byte[] ReadAndFree(DataBlob blob)
        {
            try
            {
                var result = new byte[blob.Size];
                Marshal.Copy(blob.Data, result, 0, blob.Size);
                return result;
            }
            finally
            {
                if (blob.Data != IntPtr.Zero)
                    LocalFree(blob.Data);
            }
        }
    }
}
