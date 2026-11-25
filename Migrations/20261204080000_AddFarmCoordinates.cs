using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using WebApplication1.Data;

#nullable disable

namespace WebApplication1.Migrations;

[DbContext(typeof(AppDbContext))]
[Migration("20261204080000_AddFarmCoordinates")]
public partial class AddFarmCoordinates : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<string>(name: "Address", table: "Farms", type: "nvarchar(200)", maxLength: 200, nullable: false, defaultValue: "");
        migrationBuilder.AddColumn<double>(name: "Latitude", table: "Farms", type: "float", nullable: true);
        migrationBuilder.AddColumn<double>(name: "Longitude", table: "Farms", type: "float", nullable: true);
        migrationBuilder.AddColumn<string>(name: "PlaceId", table: "Farms", type: "nvarchar(200)", maxLength: 200, nullable: true);
        migrationBuilder.Sql("UPDATE [Farms] SET [Address] = [Location] WHERE [Address] = N'';");
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(name: "Address", table: "Farms");
        migrationBuilder.DropColumn(name: "Latitude", table: "Farms");
        migrationBuilder.DropColumn(name: "Longitude", table: "Farms");
        migrationBuilder.DropColumn(name: "PlaceId", table: "Farms");
    }
}
