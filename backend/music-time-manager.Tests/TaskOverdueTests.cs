using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using music_time_manager.Persistence;
using music_time_manager.Tests.Infrastructure;
using Task = System.Threading.Tasks.Task;

namespace music_time_manager.Tests;

[Collection(ApiCollection.Name)]
public class TaskOverdueTests(ApiFactory factory)
{
    private record Named(Guid Id, string? Title);
    private record Item(Guid Id, string Title, bool IsOverdue, string? RecreatedFromTitle, List<Named> Subtasks);

    private async Task MoveStart(Guid taskId, DateTime start)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<MusicTimeManagerDbContext>();
        await db.Tasks.Where(t => t.Id == taskId).ExecuteUpdateAsync(u => u.SetProperty(t => t.DueDate, start));
    }

    [Fact]
    public async Task Recreate_replaces_the_overdue_task_and_keeps_its_title_and_subtasks()
    {
        var client = await factory.CreateApprovedClient();
        var g = $"/groups/{await client.CreateGroup()}";
        await client.PostAsJsonAsync($"{g}/tasks", new { title = "Mix the single", dueDate = DateTime.UtcNow.AddDays(1) });
        var old = (await client.GetFromJsonAsync<List<Item>>($"{g}/tasks"))!.Single();
        await client.PostAsJsonAsync($"{g}/tasks/{old.Id}/subtasks", new { title = "Vocals" });
        await MoveStart(old.Id, DateTime.UtcNow.AddHours(-2));

        var due = DateTime.UtcNow.AddDays(2).ToString("O");
        var recreate = await client.PostAsync($"{g}/tasks/{old.Id}/recreate?dueDate={Uri.EscapeDataString(due)}", null);
        Assert.Equal(HttpStatusCode.OK, recreate.StatusCode);

        var task = Assert.Single((await client.GetFromJsonAsync<List<Item>>($"{g}/tasks"))!);
        Assert.NotEqual(old.Id, task.Id);
        Assert.False(task.IsOverdue);
        Assert.Equal("Mix the single", task.RecreatedFromTitle);
        Assert.Equal("Vocals", Assert.Single(task.Subtasks).Title);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"{g}/tasks/{old.Id}")).StatusCode);
    }

    [Fact]
    public async Task Recreate_chain_carries_subtasks_and_can_drop_them_when_asked()
    {
        var client = await factory.CreateApprovedClient();
        var g = $"/groups/{await client.CreateGroup()}";
        await client.PostAsJsonAsync($"{g}/tasks", new { title = "Write lyrics", dueDate = DateTime.UtcNow.AddDays(1) });
        var id = (await client.GetFromJsonAsync<List<Item>>($"{g}/tasks"))!.Single().Id;
        await client.PostAsJsonAsync($"{g}/tasks/{id}/subtasks", new { title = "Verse" });

        async Task<Item> Recreate(Guid taskId, string extra = "")
        {
            await MoveStart(taskId, DateTime.UtcNow.AddHours(-1));
            var due = Uri.EscapeDataString(DateTime.UtcNow.AddDays(2).ToString("O"));
            var r = await client.PostAsync($"{g}/tasks/{taskId}/recreate?dueDate={due}{extra}", null);
            Assert.Equal(HttpStatusCode.OK, r.StatusCode);
            return Assert.Single((await client.GetFromJsonAsync<List<Item>>($"{g}/tasks"))!);
        }

        // Missed four times: the subtask is still there.
        for (var i = 0; i < 4; i++) id = (await Recreate(id)).Id;
        Assert.Equal("Verse", Assert.Single((await client.GetFromJsonAsync<Item>($"{g}/tasks/{id}"))!.Subtasks).Title);

        var dropped = await Recreate(id, "&keepSubtasks=false");
        Assert.Empty(dropped.Subtasks);
    }

    [Fact]
    public async Task Timed_task_is_overdue_after_its_end_and_plain_task_at_its_time()
    {
        var client = await factory.CreateApprovedClient();
        var g = $"/groups/{await client.CreateGroup()}";
        await client.PostAsJsonAsync($"{g}/tasks", new { title = "Studio", dueDate = DateTime.UtcNow.AddDays(1), durationMinutes = 120 });
        await client.PostAsJsonAsync($"{g}/tasks", new { title = "Send stems", dueDate = DateTime.UtcNow.AddDays(1) });
        var tasks = (await client.GetFromJsonAsync<List<Item>>($"{g}/tasks"))!;
        var timed = tasks.Single(t => t.Title == "Studio");
        var plain = tasks.Single(t => t.Title == "Send stems");

        // Started an hour ago, ends in an hour: still running, not overdue.
        await MoveStart(timed.Id, DateTime.UtcNow.AddHours(-1));
        await MoveStart(plain.Id, DateTime.UtcNow.AddMinutes(-1));
        Assert.False((await client.GetFromJsonAsync<Item>($"{g}/tasks/{timed.Id}"))!.IsOverdue);
        Assert.True((await client.GetFromJsonAsync<Item>($"{g}/tasks/{plain.Id}"))!.IsOverdue);
        var overdue = (await client.GetFromJsonAsync<List<Item>>($"{g}/tasks?isOverdue=true"))!;
        Assert.Equal(plain.Id, Assert.Single(overdue).Id);

        await MoveStart(timed.Id, DateTime.UtcNow.AddHours(-3));
        Assert.True((await client.GetFromJsonAsync<Item>($"{g}/tasks/{timed.Id}"))!.IsOverdue);
        Assert.Equal(2, (await client.GetFromJsonAsync<List<Item>>($"{g}/tasks?isOverdue=true"))!.Count);
    }
}
