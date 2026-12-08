using Microsoft.EntityFrameworkCore;
using WebApplication1.Data;
using WebApplication1.Models;

namespace WebApplication1.Repositories
{
    public class FileRepository : IFileRepository
    {
        private readonly AppDbContext _context;

        public FileRepository(AppDbContext context)
        {
            _context = context;
        }

        public async Task<StoredFile> AddAsync(StoredFile file)
        {
            await _context.StoredFiles.AddAsync(file);
            await _context.SaveChangesAsync();
            return file;
        }

        public async Task<StoredFile?> GetByIdAsync(int id)
        {
            return await _context.StoredFiles.FindAsync(id);
        }

        public Task<List<StoredFile>> GetAllMetadataAsync()
        {
            return _context.StoredFiles.AsNoTracking()
                .OrderByDescending(f => f.UploadedAt)
                .ThenByDescending(f => f.Id)
                .Select(f => new StoredFile
                {
                    Id = f.Id,
                    FileName = f.FileName,
                    ContentType = f.ContentType,
                    Content = Array.Empty<byte>(),
                    Length = f.Length,
                    UploadedAt = f.UploadedAt
                })
                .Take(200)
                .ToListAsync();
        }

        public async Task<bool> DeleteAsync(int id)
        {
            var file = await _context.StoredFiles.FindAsync(id);
            if (file == null) return false;
            _context.StoredFiles.Remove(file);
            await _context.SaveChangesAsync();
            return true;
        }
    }
}