using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using WebApplication1.Data;

#nullable disable

namespace WebApplication1.Migrations;

[DbContext(typeof(AppDbContext))]
[Migration("20261205120000_AddFinancialAndYieldModules")]
public partial class AddFinancialAndYieldModules : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "FarmExpenses",
            columns: table => new
            {
                Id = table.Column<int>(type: "int", nullable: false).Annotation("SqlServer:Identity", "1, 1"),
                FarmId = table.Column<int>(type: "int", nullable: false),
                PlantingId = table.Column<int>(type: "int", nullable: true),
                Category = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                Description = table.Column<string>(type: "nvarchar(160)", maxLength: 160, nullable: false),
                Amount = table.Column<decimal>(type: "decimal(18,2)", precision: 18, scale: 2, nullable: false),
                ExpenseDate = table.Column<DateTime>(type: "datetime2", nullable: false),
                Notes = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false, defaultValueSql: "GETUTCDATE()")
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_FarmExpenses", x => x.Id);
                table.ForeignKey("FK_FarmExpenses_Farms_FarmId", x => x.FarmId, "Farms", "Id", onDelete: ReferentialAction.Restrict);
                table.ForeignKey("FK_FarmExpenses_Plantings_PlantingId", x => x.PlantingId, "Plantings", "Id", onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "FarmRevenues",
            columns: table => new
            {
                Id = table.Column<int>(type: "int", nullable: false).Annotation("SqlServer:Identity", "1, 1"),
                FarmId = table.Column<int>(type: "int", nullable: false),
                PlantingId = table.Column<int>(type: "int", nullable: true),
                HarvestId = table.Column<int>(type: "int", nullable: true),
                Description = table.Column<string>(type: "nvarchar(160)", maxLength: 160, nullable: false),
                QuantityKg = table.Column<decimal>(type: "decimal(18,3)", precision: 18, scale: 3, nullable: false),
                UnitPricePerKg = table.Column<decimal>(type: "decimal(18,2)", precision: 18, scale: 2, nullable: false),
                Amount = table.Column<decimal>(type: "decimal(18,2)", precision: 18, scale: 2, nullable: false),
                RevenueDate = table.Column<DateTime>(type: "datetime2", nullable: false),
                Notes = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false, defaultValueSql: "GETUTCDATE()")
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_FarmRevenues", x => x.Id);
                table.ForeignKey("FK_FarmRevenues_Farms_FarmId", x => x.FarmId, "Farms", "Id", onDelete: ReferentialAction.Restrict);
                table.ForeignKey("FK_FarmRevenues_Harvests_HarvestId", x => x.HarvestId, "Harvests", "Id", onDelete: ReferentialAction.Restrict);
                table.ForeignKey("FK_FarmRevenues_Plantings_PlantingId", x => x.PlantingId, "Plantings", "Id", onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "YieldPredictions",
            columns: table => new
            {
                Id = table.Column<int>(type: "int", nullable: false).Annotation("SqlServer:Identity", "1, 1"),
                FarmId = table.Column<int>(type: "int", nullable: false),
                PlantingId = table.Column<int>(type: "int", nullable: false),
                AreaHectares = table.Column<decimal>(type: "decimal(18,3)", precision: 18, scale: 3, nullable: false),
                PredictedQuantityKg = table.Column<decimal>(type: "decimal(18,2)", precision: 18, scale: 2, nullable: true),
                HistoricalYieldKgPerHectare = table.Column<decimal>(type: "decimal(18,2)", precision: 18, scale: 2, nullable: true),
                TrainingSeasonCount = table.Column<int>(type: "int", nullable: false),
                Status = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: false),
                Method = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: false),
                FeaturesJson = table.Column<string>(type: "nvarchar(max)", nullable: false),
                GeneratedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false, defaultValueSql: "GETUTCDATE()")
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_YieldPredictions", x => x.Id);
                table.ForeignKey("FK_YieldPredictions_Farms_FarmId", x => x.FarmId, "Farms", "Id", onDelete: ReferentialAction.Restrict);
                table.ForeignKey("FK_YieldPredictions_Plantings_PlantingId", x => x.PlantingId, "Plantings", "Id", onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateIndex("IX_FarmExpenses_FarmId_ExpenseDate", "FarmExpenses", new[] { "FarmId", "ExpenseDate" });
        migrationBuilder.CreateIndex("IX_FarmExpenses_PlantingId", "FarmExpenses", "PlantingId");
        migrationBuilder.CreateIndex("IX_FarmRevenues_FarmId_RevenueDate", "FarmRevenues", new[] { "FarmId", "RevenueDate" });
        migrationBuilder.CreateIndex("IX_FarmRevenues_HarvestId", "FarmRevenues", "HarvestId");
        migrationBuilder.CreateIndex("IX_FarmRevenues_PlantingId", "FarmRevenues", "PlantingId");
        migrationBuilder.CreateIndex("IX_YieldPredictions_FarmId_GeneratedAtUtc", "YieldPredictions", new[] { "FarmId", "GeneratedAtUtc" });
        migrationBuilder.CreateIndex("IX_YieldPredictions_PlantingId", "YieldPredictions", "PlantingId");
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(name: "FarmExpenses");
        migrationBuilder.DropTable(name: "FarmRevenues");
        migrationBuilder.DropTable(name: "YieldPredictions");
    }
}
