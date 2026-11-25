using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace WebApplication1.Migrations
{
    /// <inheritdoc />
    public partial class AddPestIncidentWorkflow : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<decimal>(
                name: "AffectedArea",
                table: "PestIncidents",
                type: "decimal(12,2)",
                precision: 12,
                scale: 2,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "IdentificationStatus",
                table: "PestIncidents",
                type: "nvarchar(20)",
                maxLength: 20,
                nullable: false,
                defaultValue: "Suspected");

            migrationBuilder.AddColumn<string>(
                name: "IncidentType",
                table: "PestIncidents",
                type: "nvarchar(20)",
                maxLength: 20,
                nullable: false,
                defaultValue: "Pest");

            migrationBuilder.AddColumn<int>(
                name: "ReportedByUserId",
                table: "PestIncidents",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Symptoms",
                table: "PestIncidents",
                type: "nvarchar(1000)",
                maxLength: 1000,
                nullable: false,
                defaultValue: "");

            migrationBuilder.CreateTable(
                name: "PestIncidentAttachments",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    PestIncidentId = table.Column<int>(type: "int", nullable: false),
                    StoredFileId = table.Column<int>(type: "int", nullable: false),
                    Category = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    UploadedByUserId = table.Column<int>(type: "int", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false, defaultValueSql: "GETUTCDATE()")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PestIncidentAttachments", x => x.Id);
                    table.ForeignKey(
                        name: "FK_PestIncidentAttachments_PestIncidents_PestIncidentId",
                        column: x => x.PestIncidentId,
                        principalTable: "PestIncidents",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_PestIncidentAttachments_StoredFiles_StoredFileId",
                        column: x => x.StoredFileId,
                        principalTable: "StoredFiles",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_PestIncidentAttachments_Users_UploadedByUserId",
                        column: x => x.UploadedByUserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "PestInspections",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    PestIncidentId = table.Column<int>(type: "int", nullable: false),
                    InspectionDate = table.Column<DateTime>(type: "datetime2", nullable: false),
                    Severity = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    AffectedArea = table.Column<decimal>(type: "decimal(12,2)", precision: 12, scale: 2, nullable: true),
                    Symptoms = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: false),
                    Assessment = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    Notes = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: false),
                    InspectedByUserId = table.Column<int>(type: "int", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false, defaultValueSql: "GETUTCDATE()")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PestInspections", x => x.Id);
                    table.ForeignKey(
                        name: "FK_PestInspections_PestIncidents_PestIncidentId",
                        column: x => x.PestIncidentId,
                        principalTable: "PestIncidents",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_PestInspections_Users_InspectedByUserId",
                        column: x => x.InspectedByUserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "PestTreatments",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    PestIncidentId = table.Column<int>(type: "int", nullable: false),
                    TreatmentMethod = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    ProductName = table.Column<string>(type: "nvarchar(150)", maxLength: 150, nullable: false),
                    ActiveIngredient = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    Dosage = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: false),
                    TreatedArea = table.Column<decimal>(type: "decimal(12,2)", precision: 12, scale: 2, nullable: true),
                    TreatmentDate = table.Column<DateTime>(type: "datetime2", nullable: false),
                    PerformedByUserId = table.Column<int>(type: "int", nullable: false),
                    Notes = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false, defaultValueSql: "GETUTCDATE()")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PestTreatments", x => x.Id);
                    table.ForeignKey(
                        name: "FK_PestTreatments_PestIncidents_PestIncidentId",
                        column: x => x.PestIncidentId,
                        principalTable: "PestIncidents",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_PestTreatments_Users_PerformedByUserId",
                        column: x => x.PerformedByUserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_PestIncidents_ReportedByUserId",
                table: "PestIncidents",
                column: "ReportedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_PestIncidentAttachments_PestIncidentId_CreatedAt",
                table: "PestIncidentAttachments",
                columns: new[] { "PestIncidentId", "CreatedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_PestIncidentAttachments_StoredFileId",
                table: "PestIncidentAttachments",
                column: "StoredFileId");

            migrationBuilder.CreateIndex(
                name: "IX_PestIncidentAttachments_UploadedByUserId",
                table: "PestIncidentAttachments",
                column: "UploadedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_PestInspections_InspectedByUserId",
                table: "PestInspections",
                column: "InspectedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_PestInspections_PestIncidentId_InspectionDate",
                table: "PestInspections",
                columns: new[] { "PestIncidentId", "InspectionDate" });

            migrationBuilder.CreateIndex(
                name: "IX_PestTreatments_PerformedByUserId",
                table: "PestTreatments",
                column: "PerformedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_PestTreatments_PestIncidentId_TreatmentDate",
                table: "PestTreatments",
                columns: new[] { "PestIncidentId", "TreatmentDate" });

            migrationBuilder.AddForeignKey(
                name: "FK_PestIncidents_Users_ReportedByUserId",
                table: "PestIncidents",
                column: "ReportedByUserId",
                principalTable: "Users",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_PestIncidents_Users_ReportedByUserId",
                table: "PestIncidents");

            migrationBuilder.DropTable(
                name: "PestIncidentAttachments");

            migrationBuilder.DropTable(
                name: "PestInspections");

            migrationBuilder.DropTable(
                name: "PestTreatments");

            migrationBuilder.DropIndex(
                name: "IX_PestIncidents_ReportedByUserId",
                table: "PestIncidents");

            migrationBuilder.DropColumn(
                name: "AffectedArea",
                table: "PestIncidents");

            migrationBuilder.DropColumn(
                name: "IdentificationStatus",
                table: "PestIncidents");

            migrationBuilder.DropColumn(
                name: "IncidentType",
                table: "PestIncidents");

            migrationBuilder.DropColumn(
                name: "ReportedByUserId",
                table: "PestIncidents");

            migrationBuilder.DropColumn(
                name: "Symptoms",
                table: "PestIncidents");
        }
    }
}
