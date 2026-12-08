# SmartFarm ESP32 Telemetry & Irrigation Firmware

This sketch sends soil moisture, DHT22 temperature/humidity, and optional BH1750 illuminance to `POST /api/iot/readings` over **HTTPS** (Render production) or **HTTP** (local LAN), authenticated via the `X-Device-Key` header.

## Setup

1. Provision a sensor device for the target field in the SmartFarm **Sensors & IoT** screen and copy its `deviceCode` and one-time `apiKey`.
2. Copy `secrets.example.h` to `secrets.h` (`secrets.h` is ignored by Git) and fill in:
   - `WIFI_SSID` / `WIFI_PASSWORD`
   - `API_BASE_URL` (`https://smartfarm-app-jchc.onrender.com` for Render, or `http://<LAN-IP>:5269` for local development)
   - `DEVICE_CODE` / `DEVICE_API_KEY`
   - Calibrated `SOIL_DRY_RAW` and `SOIL_WET_RAW` values
3. Install Arduino libraries **ArduinoJson (v7.x)**, **DHT sensor library** (+ **Adafruit Unified Sensor**), and **BH1750**; select your ESP32 board and upload `SmartFarmESP32.ino`.

## Wiring & Behavior

- **Pins:** Capacitive soil probe on **GPIO 34** (ADC1 — always use GPIO 32–39 while Wi-Fi is active; ADC2 conflicts with Wi-Fi), DHT22 data on **GPIO 4**, optional BH1750 on default I²C SDA/SCL pins.
- **Sampling & Urgent Push:** Sensors are read every **3 seconds**. Telemetry is sent every **30 seconds** with a UTC timestamp (`measuredAtUtc`) and unique `messageId`, or **immediately** (10-second cooldown) if temperature exceeds `URGENT_TEMP_HIGH_C` (default `38°C`) or soil moisture drops below `URGENT_SOIL_LOW_PERCENT` (default `20%`).
- **Two-Way Pump Control:** Disabled by default (`PUMP_RELAY_ENABLED = false`). After verifying the relay pin and active level, enable it in `secrets.h` to poll `GET /api/iot/devices/{deviceCode}/pump-command` every 5 seconds with local stale-command (`15s`) and `maxRunSeconds` safety shutoffs.
- **TLS Note:** `ALLOW_INSECURE_TLS = true` allows quick testing against Render HTTPS without embedding a Root CA. For long-term production deployments, set `ALLOW_INSECURE_TLS = false` and set `API_ROOT_CA` to the server's Root CA certificate PEM.
