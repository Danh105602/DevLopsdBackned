using System.ComponentModel.DataAnnotations;

namespace WebApplication1.DTOs.Farm
{
    public class FarmCreateDto
    {
        [Required]
        [MaxLength(100)]
        public string Name { get; set; } = string.Empty;

        [MaxLength(200)]
        public string? Location { get; set; }

        [MaxLength(200)]
        public string? Address { get; set; }

        [Range(-90, 90)]
        public double? Latitude { get; set; }

        [Range(-180, 180)]
        public double? Longitude { get; set; }

        [MaxLength(200)]
        public string? PlaceId { get; set; }

        [Range(0, 1000000)]
        public double Area { get; set; }

        [Range(1, int.MaxValue)]
        public int OwnerId { get; set; }
    }
}
