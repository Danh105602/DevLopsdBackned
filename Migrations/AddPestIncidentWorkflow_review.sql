BEGIN TRANSACTION;
IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261201035050_AddPestIncidentWorkflow'
)
BEGIN
    ALTER TABLE [PestIncidents] ADD [AffectedArea] decimal(12,2) NULL;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261201035050_AddPestIncidentWorkflow'
)
BEGIN
    ALTER TABLE [PestIncidents] ADD [IdentificationStatus] nvarchar(20) NOT NULL DEFAULT N'Suspected';
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261201035050_AddPestIncidentWorkflow'
)
BEGIN
    ALTER TABLE [PestIncidents] ADD [IncidentType] nvarchar(20) NOT NULL DEFAULT N'Pest';
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261201035050_AddPestIncidentWorkflow'
)
BEGIN
    ALTER TABLE [PestIncidents] ADD [ReportedByUserId] int NULL;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261201035050_AddPestIncidentWorkflow'
)
BEGIN
    ALTER TABLE [PestIncidents] ADD [Symptoms] nvarchar(1000) NOT NULL DEFAULT N'';
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261201035050_AddPestIncidentWorkflow'
)
BEGIN
    CREATE TABLE [PestIncidentAttachments] (
        [Id] int NOT NULL IDENTITY,
        [PestIncidentId] int NOT NULL,
        [StoredFileId] int NOT NULL,
        [Category] nvarchar(30) NOT NULL,
        [UploadedByUserId] int NOT NULL,
        [CreatedAt] datetime2 NOT NULL DEFAULT (GETUTCDATE()),
        CONSTRAINT [PK_PestIncidentAttachments] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_PestIncidentAttachments_PestIncidents_PestIncidentId] FOREIGN KEY ([PestIncidentId]) REFERENCES [PestIncidents] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [FK_PestIncidentAttachments_StoredFiles_StoredFileId] FOREIGN KEY ([StoredFileId]) REFERENCES [StoredFiles] ([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_PestIncidentAttachments_Users_UploadedByUserId] FOREIGN KEY ([UploadedByUserId]) REFERENCES [Users] ([Id]) ON DELETE NO ACTION
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261201035050_AddPestIncidentWorkflow'
)
BEGIN
    CREATE TABLE [PestInspections] (
        [Id] int NOT NULL IDENTITY,
        [PestIncidentId] int NOT NULL,
        [InspectionDate] datetime2 NOT NULL,
        [Severity] nvarchar(20) NOT NULL,
        [AffectedArea] decimal(12,2) NULL,
        [Symptoms] nvarchar(1000) NOT NULL,
        [Assessment] nvarchar(30) NOT NULL,
        [Notes] nvarchar(1000) NOT NULL,
        [InspectedByUserId] int NOT NULL,
        [CreatedAt] datetime2 NOT NULL DEFAULT (GETUTCDATE()),
        CONSTRAINT [PK_PestInspections] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_PestInspections_PestIncidents_PestIncidentId] FOREIGN KEY ([PestIncidentId]) REFERENCES [PestIncidents] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [FK_PestInspections_Users_InspectedByUserId] FOREIGN KEY ([InspectedByUserId]) REFERENCES [Users] ([Id]) ON DELETE NO ACTION
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261201035050_AddPestIncidentWorkflow'
)
BEGIN
    CREATE TABLE [PestTreatments] (
        [Id] int NOT NULL IDENTITY,
        [PestIncidentId] int NOT NULL,
        [TreatmentMethod] nvarchar(30) NOT NULL,
        [ProductName] nvarchar(150) NOT NULL,
        [ActiveIngredient] nvarchar(100) NOT NULL,
        [Dosage] nvarchar(50) NOT NULL,
        [TreatedArea] decimal(12,2) NULL,
        [TreatmentDate] datetime2 NOT NULL,
        [PerformedByUserId] int NOT NULL,
        [Notes] nvarchar(1000) NOT NULL,
        [CreatedAt] datetime2 NOT NULL DEFAULT (GETUTCDATE()),
        CONSTRAINT [PK_PestTreatments] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_PestTreatments_PestIncidents_PestIncidentId] FOREIGN KEY ([PestIncidentId]) REFERENCES [PestIncidents] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [FK_PestTreatments_Users_PerformedByUserId] FOREIGN KEY ([PerformedByUserId]) REFERENCES [Users] ([Id]) ON DELETE NO ACTION
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261201035050_AddPestIncidentWorkflow'
)
BEGIN
    CREATE INDEX [IX_PestIncidents_ReportedByUserId] ON [PestIncidents] ([ReportedByUserId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261201035050_AddPestIncidentWorkflow'
)
BEGIN
    CREATE INDEX [IX_PestIncidentAttachments_PestIncidentId_CreatedAt] ON [PestIncidentAttachments] ([PestIncidentId], [CreatedAt]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261201035050_AddPestIncidentWorkflow'
)
BEGIN
    CREATE INDEX [IX_PestIncidentAttachments_StoredFileId] ON [PestIncidentAttachments] ([StoredFileId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261201035050_AddPestIncidentWorkflow'
)
BEGIN
    CREATE INDEX [IX_PestIncidentAttachments_UploadedByUserId] ON [PestIncidentAttachments] ([UploadedByUserId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261201035050_AddPestIncidentWorkflow'
)
BEGIN
    CREATE INDEX [IX_PestInspections_InspectedByUserId] ON [PestInspections] ([InspectedByUserId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261201035050_AddPestIncidentWorkflow'
)
BEGIN
    CREATE INDEX [IX_PestInspections_PestIncidentId_InspectionDate] ON [PestInspections] ([PestIncidentId], [InspectionDate]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261201035050_AddPestIncidentWorkflow'
)
BEGIN
    CREATE INDEX [IX_PestTreatments_PerformedByUserId] ON [PestTreatments] ([PerformedByUserId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261201035050_AddPestIncidentWorkflow'
)
BEGIN
    CREATE INDEX [IX_PestTreatments_PestIncidentId_TreatmentDate] ON [PestTreatments] ([PestIncidentId], [TreatmentDate]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261201035050_AddPestIncidentWorkflow'
)
BEGIN
    ALTER TABLE [PestIncidents] ADD CONSTRAINT [FK_PestIncidents_Users_ReportedByUserId] FOREIGN KEY ([ReportedByUserId]) REFERENCES [Users] ([Id]) ON DELETE NO ACTION;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261201035050_AddPestIncidentWorkflow'
)
BEGIN
    INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion])
    VALUES (N'20261201035050_AddPestIncidentWorkflow', N'10.0.14');
END;

COMMIT;
GO

