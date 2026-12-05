using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using WebApplication1.Data;

#nullable disable

namespace WebApplication1.Migrations;

[DbContext(typeof(AppDbContext))]
[Migration("20261204140000_AddIrrigationControl")]
public partial class AddIrrigationControl : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<string>(name: "IrrigationMode", table: "SensorDevices", type: "nvarchar(20)", maxLength: 20, nullable: false, defaultValue: "Manual");
        migrationBuilder.AddColumn<bool>(name: "PumpDesiredOn", table: "SensorDevices", type: "bit", nullable: false, defaultValue: false);
        migrationBuilder.AddColumn<bool>(name: "PumpEmergencyStopped", table: "SensorDevices", type: "bit", nullable: false, defaultValue: false);
        migrationBuilder.AddColumn<decimal>(name: "SoilMoistureStartThresholdPercent", table: "SensorDevices", type: "decimal(18,2)", nullable: false, defaultValue: 30m);
        migrationBuilder.AddColumn<int>(name: "PumpMaxRunSeconds", table: "SensorDevices", type: "int", nullable: false, defaultValue: 300);
        migrationBuilder.AddColumn<int>(name: "PumpCooldownSeconds", table: "SensorDevices", type: "int", nullable: false, defaultValue: 600);
        migrationBuilder.AddColumn<DateTime>(name: "PumpStartedAtUtc", table: "SensorDevices", type: "datetime2", nullable: true);
        migrationBuilder.AddColumn<DateTime>(name: "PumpNextAllowedAtUtc", table: "SensorDevices", type: "datetime2", nullable: true);
        migrationBuilder.AddColumn<DateTime>(name: "PumpStateChangedAtUtc", table: "SensorDevices", type: "datetime2", nullable: true);
        migrationBuilder.AddColumn<string>(name: "PumpLastReason", table: "SensorDevices", type: "nvarchar(160)", maxLength: 160, nullable: true);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(name: "IrrigationMode", table: "SensorDevices");
        migrationBuilder.DropColumn(name: "PumpDesiredOn", table: "SensorDevices");
        migrationBuilder.DropColumn(name: "PumpEmergencyStopped", table: "SensorDevices");
        migrationBuilder.DropColumn(name: "SoilMoistureStartThresholdPercent", table: "SensorDevices");
        migrationBuilder.DropColumn(name: "PumpMaxRunSeconds", table: "SensorDevices");
        migrationBuilder.DropColumn(name: "PumpCooldownSeconds", table: "SensorDevices");
        migrationBuilder.DropColumn(name: "PumpStartedAtUtc", table: "SensorDevices");
        migrationBuilder.DropColumn(name: "PumpNextAllowedAtUtc", table: "SensorDevices");
        migrationBuilder.DropColumn(name: "PumpStateChangedAtUtc", table: "SensorDevices");
        migrationBuilder.DropColumn(name: "PumpLastReason", table: "SensorDevices");
    }
}
