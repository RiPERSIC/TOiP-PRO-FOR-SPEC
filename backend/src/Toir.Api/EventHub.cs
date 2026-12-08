using System.Collections.Concurrent;
using System.Text.Json;
using System.Threading.Channels;

namespace Toir.Api;

public sealed record HubEvent(string Type, string Id, string Status, DateTime Timestamp);

/// <summary>
/// In-memory fan-out for Server-Sent Events. Each subscriber gets a bounded
/// channel; a slow client drops its oldest events instead of blocking a request.
/// </summary>
public sealed class EventHub
{
    private sealed record Subscription(Channel<HubEvent> Channel);
    private readonly ConcurrentDictionary<Guid, Subscription> subscriptions = new();

    public (Guid Id, ChannelReader<HubEvent> Reader) Subscribe()
    {
        var channel = Channel.CreateBounded<HubEvent>(new BoundedChannelOptions(64)
        {
            FullMode = BoundedChannelFullMode.DropOldest,
            SingleReader = true,
            SingleWriter = false
        });
        var id = Guid.NewGuid();
        subscriptions[id] = new Subscription(channel);
        return (id, channel.Reader);
    }

    public void Unsubscribe(Guid id)
    {
        if (subscriptions.TryRemove(id, out var subscription))
            subscription.Channel.Writer.TryComplete();
    }

    public void Publish(IEnumerable<HubEvent> events)
    {
        foreach (var item in events)
        foreach (var subscription in subscriptions.Values)
            subscription.Channel.Writer.TryWrite(item);
    }

    public int SubscriberCount => subscriptions.Count;
}

public static class EventStream
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);
    private static readonly TimeSpan Heartbeat = TimeSpan.FromSeconds(15);

    public static async Task Stream(HttpContext http, Security security, EventHub hub, Npgsql.NpgsqlDataSource source)
    {
        try
        {
            // Authentication may also be passed as a query parameter because the
            // browser EventSource API cannot set an Authorization header. Use a
            // short-lived connection: an SSE stream can stay open for hours and
            // must not hold a database pool slot for its whole lifetime.
            await using (var connection = await source.OpenConnectionAsync())
            {
                if (!http.Request.Headers.ContainsKey("Authorization") && http.Request.Query["access_token"].FirstOrDefault() is string queryToken)
                    http.Request.Headers.Authorization = "Bearer " + queryToken;
                await security.Authenticate(new Db(connection), http);
            }

            http.Response.StatusCode = 200;
            http.Response.ContentType = "text/event-stream";
            http.Response.Headers.CacheControl = "no-cache";
            http.Response.Headers["X-Accel-Buffering"] = "no";

            var ct = http.RequestAborted;
            await Write(http, "event: ready\ndata: {\"type\":\"ready\"}\n\n", ct);
            var (id, reader) = hub.Subscribe();
            try
            {
                while (!ct.IsCancellationRequested)
                {
                    using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
                    timeout.CancelAfter(Heartbeat);
                    bool available;
                    try
                    {
                        available = await reader.WaitToReadAsync(timeout.Token);
                    }
                    catch (OperationCanceledException) when (!ct.IsCancellationRequested)
                    {
                        await Write(http, ": heartbeat\n\n", ct);
                        continue;
                    }
                    if (!available)
                        break;
                    while (reader.TryRead(out var item))
                    {
                        var data = JsonSerializer.Serialize(new { type = item.Type, id = item.Id, status = item.Status, timestamp = item.Timestamp }, JsonOptions);
                        await Write(http, "event: changed\ndata: " + data + "\n\n", ct);
                    }
                }
            }
            finally
            {
                hub.Unsubscribe(id);
            }
        }
        catch (OperationCanceledException) when (http.RequestAborted.IsCancellationRequested)
        {
            // Client disconnected; that is a normal end of an SSE stream.
        }
    }

    private static async Task Write(HttpContext http, string text, CancellationToken ct)
    {
        await http.Response.WriteAsync(text, ct);
        await http.Response.Body.FlushAsync(ct);
    }
}
