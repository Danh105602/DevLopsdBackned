namespace WebApplication1.DTOs.PestIncident
{
    public class PestIncidentStatisticsDto
    {
        public int Total { get; set; }
        public int InProgress { get; set; }
        public int Controlled { get; set; }
        public int Critical { get; set; }
        public decimal AffectedAreaTotal { get; set; }
        public double ControlledRatePercent { get; set; }
        public double AverageTreatmentsPerIncident { get; set; }
        public List<PestIncidentCountDto> ByMonth { get; set; } = [];
        public List<PestIncidentCountDto> ByType { get; set; } = [];
        public List<PestIncidentCountDto> BySeverity { get; set; } = [];
        public List<PestIncidentCountDto> ByField { get; set; } = [];
    }

    public class PestIncidentCountDto
    {
        public string Name { get; set; } = string.Empty;
        public int Count { get; set; }
        public decimal? AffectedArea { get; set; }
    }
}
