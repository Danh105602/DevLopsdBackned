using WebApplication1.Models;
using WebApplication1.DTOs.PestIncident;

namespace WebApplication1.Repositories
{
    public interface IPestIncidentRepository
    {
        Task<List<PestIncident>> GetAllAsync(PestIncidentFilterDto filter);
        Task<PestIncident?> GetByIdAsync(int id);
        Task<PestIncident> CreateAsync(PestIncident incident);
        Task<PestIncident?> UpdateAsync(int id, PestIncident incident);
        Task<bool> DeleteAsync(int id);
        Task<PestTreatment> AddTreatmentAsync(PestTreatment treatment);
        Task<PestInspection> AddInspectionAsync(PestInspection inspection);
        Task<PestIncidentAttachment> AddAttachmentAsync(PestIncidentAttachment attachment);
        Task<bool> DeleteAttachmentAsync(int attachmentId);
        Task<PestIncidentAttachment?> GetAttachmentAsync(int attachmentId);
        Task<(bool IsAttached, int? PlantingId)> GetAttachmentAccessAsync(int storedFileId);
    }
}
