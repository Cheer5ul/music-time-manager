using System.Net;
using System.Net.Http.Json;
using music_time_manager.Tests.Infrastructure;

namespace music_time_manager.Tests;

[Collection(ApiCollection.Name)]
public class TaskTests(ApiFactory factory)
{
    private record MeResponse(Guid Id, string Username);
    private record Named(Guid Id, string? Username, string? Title);
    private record ListedTask(Guid Id, List<Named> Assignees, List<Named> Subtasks);
    private record TaskItem(Guid Id, string Title, string? Description, string Status, Guid CreatedBy, bool IsOverdue);

    [Fact]
    public async Task Created_task_is_returned_by_list_and_details()
    {
        var client = await factory.CreateApprovedClient();
        var g = $"/groups/{await client.CreateGroup()}";
        var me = await client.GetFromJsonAsync<MeResponse>("/auth/me");
        var title = $"Mix {Guid.NewGuid():N}"[..20];

        var create = await client.PostAsJsonAsync($"{g}/tasks",
            new { title, dueDate = DateTime.UtcNow.AddDays(3), description = "First pass" });
        Assert.Equal(HttpStatusCode.OK, create.StatusCode);

        var mine = await client.GetFromJsonAsync<List<TaskItem>>($"{g}/tasks?createdBy={me!.Id}");
        var task = Assert.Single(mine!);
        Assert.Equal(title, task.Title);
        Assert.Equal("ToDo", task.Status);
        Assert.False(task.IsOverdue);

        var details = await client.GetFromJsonAsync<TaskItem>($"{g}/tasks/{task.Id}");
        Assert.Equal("First pass", details!.Description);

        // The list shows assignees and subtasks, not only the details view.
        await client.PutAsJsonAsync($"{g}/tasks/{task.Id}/assignees", new { userIds = new[] { me.Id } });
        await client.PostAsJsonAsync($"{g}/tasks/{task.Id}/subtasks", new { title = "Vocals" });
        var listed = (await client.GetFromJsonAsync<List<ListedTask>>($"{g}/tasks"))!.Single();
        Assert.Equal(me.Id, Assert.Single(listed.Assignees).Id);
        Assert.Equal("Vocals", Assert.Single(listed.Subtasks).Title);
    }

    [Fact]
    public async Task Task_without_assignees_is_created()
    {
        var client = await factory.CreateApprovedClient();
        var g = $"/groups/{await client.CreateGroup()}";

        var create = await client.PostAsJsonAsync($"{g}/tasks",
            new { title = "Nobody yet", dueDate = DateTime.UtcNow.AddDays(1), description = (string?)null });
        Assert.Equal(HttpStatusCode.OK, create.StatusCode);

        var listed = (await client.GetFromJsonAsync<List<ListedTask>>($"{g}/tasks"))!.Single();
        Assert.Empty(listed.Assignees);
        var details = await client.GetAsync($"{g}/tasks/{listed.Id}");
        Assert.Equal(HttpStatusCode.OK, details.StatusCode);
    }

    [Fact]
    public async Task Task_with_past_due_date_is_rejected()
    {
        var client = await factory.CreateApprovedClient();
        var g = $"/groups/{await client.CreateGroup()}";

        var create = await client.PostAsJsonAsync($"{g}/tasks",
            new { title = "Too late", dueDate = DateTime.UtcNow.AddDays(-1), description = (string?)null });

        Assert.Equal(HttpStatusCode.BadRequest, create.StatusCode);
    }

    [Fact]
    public async Task Status_update_and_delete_work()
    {
        var client = await factory.CreateApprovedClient();
        var g = $"/groups/{await client.CreateGroup()}";
        var me = await client.GetFromJsonAsync<MeResponse>("/auth/me");
        await client.PostAsJsonAsync($"{g}/tasks",
            new { title = "Record vocals", dueDate = DateTime.UtcNow.AddDays(2), description = (string?)null });
        var task = (await client.GetFromJsonAsync<List<TaskItem>>($"{g}/tasks?createdBy={me!.Id}"))!.Single();

        var status = await client.PatchAsync($"{g}/tasks/{task.Id}/status?status=Done", null);
        Assert.Equal(HttpStatusCode.OK, status.StatusCode);
        Assert.Equal("Done", (await client.GetFromJsonAsync<TaskItem>($"{g}/tasks/{task.Id}"))!.Status);

        var delete = await client.DeleteAsync($"{g}/tasks/{task.Id}");
        Assert.Equal(HttpStatusCode.OK, delete.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"{g}/tasks/{task.Id}")).StatusCode);
    }

    private record Timed(Guid Id, DateTime DueDate, int? DurationMinutes);

    [Fact]
    public async Task Duration_is_saved_moved_changed_and_cleared()
    {
        var client = await factory.CreateApprovedClient();
        var g = $"/groups/{await client.CreateGroup()}";

        var bad = await client.PostAsJsonAsync($"{g}/tasks",
            new { title = "Too long", dueDate = DateTime.UtcNow.AddDays(1), durationMinutes = 2000 });
        Assert.Equal(HttpStatusCode.BadRequest, bad.StatusCode);

        var create = await client.PostAsJsonAsync($"{g}/tasks",
            new { title = "Session", dueDate = DateTime.UtcNow.AddDays(1), durationMinutes = 90 });
        Assert.Equal(HttpStatusCode.OK, create.StatusCode);
        var task = (await client.GetFromJsonAsync<List<Timed>>($"{g}/tasks"))!.Single();
        Assert.Equal(90, task.DurationMinutes);

        // Drag in the day view: new start and new length in one request.
        var newStart = DateTime.UtcNow.AddDays(2);
        var move = await client.PatchAsJsonAsync($"{g}/tasks/{task.Id}/", new { dueDate = newStart, durationMinutes = 45 });
        Assert.Equal(HttpStatusCode.OK, move.StatusCode);
        var moved = await client.GetFromJsonAsync<Timed>($"{g}/tasks/{task.Id}");
        Assert.Equal(45, moved!.DurationMinutes);
        Assert.True(Math.Abs((moved.DueDate.ToUniversalTime() - newStart).TotalSeconds) < 1);

        var clear = await client.PatchAsJsonAsync($"{g}/tasks/{task.Id}/", new { durationMinutes = 0 });
        Assert.Equal(HttpStatusCode.OK, clear.StatusCode);
        Assert.Null((await client.GetFromJsonAsync<Timed>($"{g}/tasks/{task.Id}"))!.DurationMinutes);
    }

    private record InviteCode(string Code);

    [Fact]
    public async Task Other_member_gets_a_live_event_when_a_task_is_created()
    {
        var owner = await factory.CreateApprovedClient();
        var groupId = await owner.CreateGroup();
        var invite = await (await owner.PostAsJsonAsync($"/groups/{groupId}/invites", new { })).Content.ReadFromJsonAsync<InviteCode>();
        var guest = await factory.CreateApprovedClient();
        Assert.Equal(HttpStatusCode.OK, (await guest.PostAsJsonAsync("/groups/join", new { code = invite!.Code })).StatusCode);

        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(15));
        using var stream = await guest.GetAsync("/events", HttpCompletionOption.ResponseHeadersRead, timeout.Token);
        Assert.Equal(HttpStatusCode.OK, stream.StatusCode);
        Assert.Equal("text/event-stream", stream.Content.Headers.ContentType?.MediaType);
        using var reader = new StreamReader(await stream.Content.ReadAsStreamAsync(timeout.Token));

        await owner.PostAsJsonAsync($"/groups/{groupId}/tasks", new { title = "Live one", dueDate = DateTime.UtcNow.AddDays(1) });

        string? line;
        while ((line = await reader.ReadLineAsync(timeout.Token)) is not null && line != "event: tasks") { }
        Assert.Equal("event: tasks", line);
        var data = await reader.ReadLineAsync(timeout.Token);
        Assert.Contains("\"kind\":\"created\"", data);
        Assert.Contains(groupId.ToString(), data);
    }

    private record WithReminders(Guid Id, int[]? ReminderMinutes);

    [Fact]
    public async Task Reminders_are_saved_normalized_and_can_be_changed_or_turned_off()
    {
        var client = await factory.CreateApprovedClient();
        var g = $"/groups/{await client.CreateGroup()}";

        var create = await client.PostAsJsonAsync($"{g}/tasks",
            new { title = "Mix", dueDate = DateTime.UtcNow.AddDays(3), reminderMinutes = new[] { 10, 1440, 30, 10 } });
        Assert.Equal(HttpStatusCode.OK, create.StatusCode);
        var task = (await client.GetFromJsonAsync<List<WithReminders>>($"{g}/tasks"))!.Single();
        // Duplicates dropped, earliest reminder first.
        Assert.Equal(new[] { 1440, 30, 10 }, task.ReminderMinutes);
        Assert.Equal(new[] { 1440, 30, 10 }, (await client.GetFromJsonAsync<WithReminders>($"{g}/tasks/{task.Id}"))!.ReminderMinutes);

        // Other edits leave the reminders alone.
        await client.PatchAsJsonAsync($"{g}/tasks/{task.Id}", new { title = "Mix v2" });
        Assert.Equal(new[] { 1440, 30, 10 }, (await client.GetFromJsonAsync<WithReminders>($"{g}/tasks/{task.Id}"))!.ReminderMinutes);

        var change = await client.PatchAsJsonAsync($"{g}/tasks/{task.Id}", new { reminderMinutes = new[] { 60 } });
        Assert.Equal(HttpStatusCode.OK, change.StatusCode);
        Assert.Equal(new[] { 60 }, (await client.GetFromJsonAsync<WithReminders>($"{g}/tasks/{task.Id}"))!.ReminderMinutes);

        await client.PatchAsJsonAsync($"{g}/tasks/{task.Id}", new { reminderMinutes = Array.Empty<int>() });
        Assert.Empty((await client.GetFromJsonAsync<WithReminders>($"{g}/tasks/{task.Id}"))!.ReminderMinutes!);
    }

    [Fact]
    public async Task Task_without_reminders_leaves_them_to_the_app_default()
    {
        var client = await factory.CreateApprovedClient();
        var g = $"/groups/{await client.CreateGroup()}";

        await client.PostAsJsonAsync($"{g}/tasks", new { title = "Mix", dueDate = DateTime.UtcNow.AddDays(3) });

        Assert.Null((await client.GetFromJsonAsync<List<WithReminders>>($"{g}/tasks"))!.Single().ReminderMinutes);
    }

    [Theory]
    [InlineData(new[] { -5 })]
    [InlineData(new[] { 40321 })]
    [InlineData(new[] { 1, 2, 3, 4, 5, 6 })]
    public async Task Invalid_reminders_are_rejected(int[] reminderMinutes)
    {
        var client = await factory.CreateApprovedClient();
        var g = $"/groups/{await client.CreateGroup()}";

        var create = await client.PostAsJsonAsync($"{g}/tasks",
            new { title = "Mix", dueDate = DateTime.UtcNow.AddDays(3), reminderMinutes });
        Assert.Equal(HttpStatusCode.BadRequest, create.StatusCode);

        await client.PostAsJsonAsync($"{g}/tasks", new { title = "Mix", dueDate = DateTime.UtcNow.AddDays(3) });
        var id = (await client.GetFromJsonAsync<List<WithReminders>>($"{g}/tasks"))!.Single().Id;
        var update = await client.PatchAsJsonAsync($"{g}/tasks/{id}", new { reminderMinutes });
        Assert.Equal(HttpStatusCode.BadRequest, update.StatusCode);
    }
}
