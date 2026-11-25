using WebApplication1.Models;
using WebApplication1.Repositories;
using WebApplication1.DTOs.PestIncident;

namespace WebApplication1.Services
{
    public class PestIncidentService : IPestIncidentService
    {
        private readonly IPestIncidentRepository _repository;

        public PestIncidentService(IPestIncidentRepository repository) => _repository = repository;

        public Task<List<PestIncident>> GetAllAsync(PestIncidentFilterDto filter) => _repository.GetAllAsync(filter);
        public Task<PestIncident?> GetByIdAsync(int id) => _repository.GetByIdAsync(id);
        public Task<PestIncident> CreateAsync(PestIncident incident) => _repository.CreateAsync(incident);
        public Task<PestIncident?> UpdateAsync(int id, PestIncident incident) => _repository.UpdateAsync(id, incident);
        public Task<bool> DeleteAsync(int id) => _repository.DeleteAsync(id);
        public Task<PestTreatment> AddTreatmentAsync(PestTreatment treatment) => _repository.AddTreatmentAsync(treatment);
        public Task<PestInspection> AddInspectionAsync(PestInspection inspection) => _repository.AddInspectionAsync(inspection);
        public Task<PestIncidentAttachment> AddAttachmentAsync(PestIncidentAttachment attachment) => _repository.AddAttachmentAsync(attachment);
        public Task<bool> DeleteAttachmentAsync(int attachmentId) => _repository.DeleteAttachmentAsync(attachmentId);
        public Task<PestIncidentAttachment?> GetAttachmentAsync(int attachmentId) => _repository.GetAttachmentAsync(attachmentId);
        public Task<(bool IsAttached, int? PlantingId)> GetAttachmentAccessAsync(int storedFileId) => _repository.GetAttachmentAccessAsync(storedFileId);
    }
}
