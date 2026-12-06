using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace music_time_manager.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class RecreatedFromTitle : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "RecreatedFromTitle",
                table: "Tasks",
                type: "character varying(100)",
                maxLength: 100,
                nullable: true);

            // Old recreates kept the overdue original next to the copy: keep its title on the copy,
            // move its subtasks to the end of the chain (A -> B -> C: A's and B's go to C), then delete it.
            migrationBuilder.Sql("""
                UPDATE "Tasks" t SET "RecreatedFromTitle" = o."Title"
                FROM "Tasks" o WHERE t."RecreatedFromTaskId" = o."Id";

                WITH RECURSIVE walk(src, cur) AS (
                    SELECT o."Id", o."Id" FROM "Tasks" o
                    WHERE EXISTS (SELECT 1 FROM "Tasks" c WHERE c."RecreatedFromTaskId" = o."Id")
                    UNION ALL
                    SELECT w.src, n."Id" FROM walk w
                    CROSS JOIN LATERAL (
                        SELECT c."Id" FROM "Tasks" c WHERE c."RecreatedFromTaskId" = w.cur
                        ORDER BY c."CreatedAt" DESC LIMIT 1) n
                )
                UPDATE "Subtasks" s SET "TaskId" = w.cur
                FROM walk w
                WHERE s."TaskId" = w.src AND w.cur <> w.src
                  AND NOT EXISTS (SELECT 1 FROM "Tasks" c WHERE c."RecreatedFromTaskId" = w.cur);

                DELETE FROM "Tasks" o
                WHERE EXISTS (SELECT 1 FROM "Tasks" c WHERE c."RecreatedFromTaskId" = o."Id");
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "RecreatedFromTitle",
                table: "Tasks");
        }
    }
}
