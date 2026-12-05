using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using WebApplication1.Data;

#nullable disable

namespace WebApplication1.Migrations;

[DbContext(typeof(AppDbContext))]
[Migration("20261204130000_AddLightLuxTelemetry")]
public partial class AddLightLuxTelemetry : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<decimal>(name: "LightLux", table: "SensorReadings", type: "decimal(18,2)", nullable: true);
        migrationBuilder.AddColumn<int>(name: "LightLuxCount", table: "SensorReadingAggregates", type: "int", nullable: false, defaultValue: 0);
        migrationBuilder.AddColumn<decimal>(name: "LightLuxAverage", table: "SensorReadingAggregates", type: "decimal(18,2)", nullable: true);
        migrationBuilder.AddColumn<decimal>(name: "LightLuxMinimum", table: "SensorReadingAggregates", type: "decimal(18,2)", nullable: true);
        migrationBuilder.AddColumn<decimal>(name: "LightLuxMaximum", table: "SensorReadingAggregates", type: "decimal(18,2)", nullable: true);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(name: "LightLux", table: "SensorReadings");
        migrationBuilder.DropColumn(name: "LightLuxCount", table: "SensorReadingAggregates");
        migrationBuilder.DropColumn(name: "LightLuxAverage", table: "SensorReadingAggregates");
        migrationBuilder.DropColumn(name: "LightLuxMinimum", table: "SensorReadingAggregates");
        migrationBuilder.DropColumn(name: "LightLuxMaximum", table: "SensorReadingAggregates");
    }
}
