# Stage 1: Build React Frontend
FROM node:22-alpine AS frontend-build
WORKDIR /frontend
COPY Frontend/smart-agriculture-ui/package*.json ./
RUN npm ci
COPY Frontend/smart-agriculture-ui/ ./
RUN npm run build

# Stage 2: Build .NET 10 Backend
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS backend-build
WORKDIR /src
COPY WebApplication1.csproj ./
RUN dotnet restore WebApplication1.csproj
COPY . ./
RUN dotnet publish WebApplication1.csproj -c Release -o /app/publish /p:UseAppHost=false

# Stage 3: Final Runtime Image (Backend + Static Frontend)
FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS final
WORKDIR /app
ENV ASPNETCORE_ENVIRONMENT=Production
ENV PORT=10000
EXPOSE 10000

COPY --from=backend-build /app/publish ./
COPY --from=frontend-build /frontend/dist ./wwwroot

ENTRYPOINT ["dotnet", "WebApplication1.dll"]
