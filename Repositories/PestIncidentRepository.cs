using Microsoft.EntityFrameworkCore;
using WebApplication1.Data;
using WebApplication1.Models;
using WebApplication1.DTOs.PestIncident;

namespace WebApplication1.Repositories
{
    public class PestIncidentRepository : IPestIncidentRepository
    {
        private readonly AppDbContext _context;

        public PestIncidentRepository(AppDbContext context) => _context = context;

        public Task<List<PestIncident>> GetAllAsync(PestIncidentFilterDto filter)
        {
            var query = _context.PestIncidents.AsNoTracking()
                .AsSplitQuery()
                .Include(p => p.Planting).ThenInclude(p => p!.Field).ThenInclude(f => f!.Farm)
                .Include(p => p.Planting).ThenInclude(p => p!.Crop)
                .Include(p => p.ReportedBy)
                .Include(p => p.Treatments).ThenInclude(t => t.PerformedBy)
                .Include(p => p.Inspections).ThenInclude(i => i.InspectedBy)
                .Include(p => p.Attachments).ThenInclude(a => a.StoredFile)
                .AsQueryable();

            if (!string.IsNullOrWhiteSpace(filter.Search))
            {
                var term = filter.Search.Trim();
                query = query.Where(p => p.PestName.Contains(term) || p.Symptoms.Contains(term) ||
                    p.Planting!.Field!.Name.Contains(term) || p.Planting.Field.Farm!.Name.Contains(term) ||
                    p.Planting.Crop!.Name.Contains(term));
            }
            if (filter.FarmId.HasValue) query = query.Where(p => p.Planting!.Field!.FarmId == filter.FarmId.Value);
            if (filter.FieldId.HasValue) query = query.Where(p => p.Planting!.FieldId == filter.FieldId.Value);
            if (filter.CropId.HasValue) query = query.Where(p => p.Planting!.CropId == filter.CropId.Value);
            if (!string.IsNullOrWhiteSpace(filter.Severity)) query = query.Where(p => p.Severity == filter.Severity);
            if (!string.IsNullOrWhiteSpace(filter.Status)) query = query.Where(p => p.Status == filter.Status);
            if (filter.From.HasValue) query = query.Where(p => p.DetectedDate >= filter.From.Value.Date);
            if (filter.To.HasValue) query = query.Where(p => p.DetectedDate < filter.To.Value.Date.AddDays(1));

            return query.OrderByDescending(p => p.Severity == PestIncidentSeverities.Critical)
                .ThenByDescending(p => p.Severity == PestIncidentSeverities.High)
                .ThenByDescending(p => p.Severity == PestIncidentSeverities.Medium)
                .ThenByDescending(p => p.DetectedDate).ToListAsync();
        }

        public Task<PestIncident?> GetByIdAsync(int id) => _context.PestIncidents
            .AsNoTracking()
            .AsSplitQuery()
            .Include(p => p.Planting).ThenInclude(p => p!.Field).ThenInclude(f => f!.Farm)
            .Include(p => p.Planting).ThenInclude(p => p!.Crop)
            .Include(p => p.ReportedBy)
            .Include(p => p.Treatments).ThenInclude(t => t.PerformedBy)
            .Include(p => p.Inspections).ThenInclude(i => i.InspectedBy)
            .Include(p => p.Attachments).ThenInclude(a => a.StoredFile)
            .FirstOrDefaultAsync(p => p.Id == id);

        public async Task<PestIncident> CreateAsync(PestIncident incident)
        {
            _context.PestIncidents.Add(incident);
            await _context.SaveChangesAsync();
            return incident;
        }

        public async Task<PestIncident?> UpdateAsync(int id, PestIncident incident)
        {
            var existing = await _context.PestIncidents.FindAsync(id);
            if (existing == null) return null;

            existing.PestName = incident.PestName;
            existing.IncidentType = incident.IncidentType;
            existing.IdentificationStatus = incident.IdentificationStatus;
            existing.Severity = incident.Severity;
            existing.DetectedDate = incident.DetectedDate;
            existing.AffectedArea = incident.AffectedArea;
            existing.Symptoms = incident.Symptoms;
            existing.Treatment = incident.Treatment;
            existing.Status = incident.Status;
            existing.ResolutionDate = incident.ResolutionDate;
            existing.Notes = incident.Notes;
            await _context.SaveChangesAsync();
            return existing;
        }

        public async Task<bool> DeleteAsync(int id)
        {
            var existing = await _context.PestIncidents.Include(x => x.Attachments).ThenInclude(x => x.StoredFile)
                .FirstOrDefaultAsync(x => x.Id == id);
            if (existing == null) return false;

            _context.StoredFiles.RemoveRange(existing.Attachments.Where(x => x.StoredFile != null).Select(x => x.StoredFile!));
            _context.PestIncidents.Remove(existing);
            await _context.SaveChangesAsync();
            return true;
        }

        public async Task<PestTreatment> AddTreatmentAsync(PestTreatment treatment)
        {
            _context.PestTreatments.Add(treatment);
            await _context.SaveChangesAsync();
            return await _context.PestTreatments.AsNoTracking().Include(x => x.PerformedBy)
                .FirstAsync(x => x.Id == treatment.Id);
        }

        public async Task<PestInspection> AddInspectionAsync(PestInspection inspection)
        {
            _context.PestInspections.Add(inspection);
            await _context.SaveChangesAsync();
            return await _context.PestInspections.AsNoTracking().Include(x => x.InspectedBy)
                .FirstAsync(x => x.Id == inspection.Id);
        }

        public async Task<PestIncidentAttachment> AddAttachmentAsync(PestIncidentAttachment attachment)
        {
            _context.PestIncidentAttachments.Add(attachment);
            await _context.SaveChangesAsync();
            return await _context.PestIncidentAttachments.AsNoTracking().Include(x => x.StoredFile)
                .FirstAsync(x => x.Id == attachment.Id);
        }

        public async Task<bool> DeleteAttachmentAsync(int attachmentId)
        {
            var attachment = await _context.PestIncidentAttachments.Include(x => x.StoredFile)
                .FirstOrDefaultAsync(x => x.Id == attachmentId);
            if (attachment == null) return false;
            _context.PestIncidentAttachments.Remove(attachment);
            if (attachment.StoredFile != null) _context.StoredFiles.Remove(attachment.StoredFile);
            await _context.SaveChangesAsync();
            return true;
        }

        public Task<PestIncidentAttachment?> GetAttachmentAsync(int attachmentId) =>
            _context.PestIncidentAttachments.AsNoTracking()
                .Include(x => x.PestIncident).ThenInclude(x => x!.Planting)
                .Include(x => x.StoredFile)
                .FirstOrDefaultAsync(x => x.Id == attachmentId);

        public async Task<(bool IsAttached, int? PlantingId)> GetAttachmentAccessAsync(int storedFileId)
        {
            var plantingId = await _context.PestIncidentAttachments.AsNoTracking()
                .Where(x => x.StoredFileId == storedFileId)
                .Select(x => (int?)x.PestIncident!.PlantingId).FirstOrDefaultAsync();
            return plantingId.HasValue ? (true, plantingId) : (false, null);
        }
    }
}
