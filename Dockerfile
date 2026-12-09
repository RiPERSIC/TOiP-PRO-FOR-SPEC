FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY backend/Directory.Build.props ./
COPY backend/src/Toir.Api/Toir.Api.csproj backend/src/Toir.Api/packages.lock.json src/Toir.Api/
RUN dotnet restore src/Toir.Api/Toir.Api.csproj --locked-mode
COPY backend/ ./
RUN dotnet publish src/Toir.Api/Toir.Api.csproj -c Release -o /out --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:10.0
RUN apt-get update && apt-get install -y --no-install-recommends libfontconfig1 libfreetype6 curl && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build /out .
COPY --from=build /src/sql ./sql
COPY --from=build /src/assets ./assets
COPY --from=build /src/docs ./docs
USER $APP_UID
EXPOSE 8000
ENTRYPOINT ["sh", "-c", "dotnet Toir.Api.dll --migrate || exit; if [ \"${SEED_DEMO_DATA:-0}\" = \"1\" ]; then dotnet Toir.Api.dll --seed || exit; fi; ASPNETCORE_URLS=http://0.0.0.0:${PORT:-8000} exec dotnet Toir.Api.dll"]
