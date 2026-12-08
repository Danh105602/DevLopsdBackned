#pragma once

// Copy this file to secrets.h and fill in your Wi-Fi and device values.
// Do not commit secrets.h or share the generated device key.
const char* WIFI_SSID = "your-wifi-name";
const char* WIFI_PASSWORD = "your-wifi-password";

// Render HTTPS URL (or local LAN URL such as "http://192.168.1.10:5269")
const char* API_BASE_URL = "https://smartfarm-app-jchc.onrender.com";

// Set to false and provide API_ROOT_CA PEM in production for strict TLS pinning.
constexpr bool ALLOW_INSECURE_TLS = true;
const char* API_ROOT_CA = nullptr;

// Copy these from SmartFarm UI -> Sensors & IoT after creating a device.
const char* DEVICE_CODE = "device-code-from-admin-provisioning";
const char* DEVICE_API_KEY = "device-key-shown-once-by-admin";

// Calibrate these values from your own capacitive probe (GPIO 34 / ADC1).
// Most capacitive probes read higher in dry soil and lower in wet soil.
constexpr int SOIL_DRY_RAW = 3500;
constexpr int SOIL_WET_RAW = 1500;

// Urgent telemetry push thresholds (bypasses the regular 30s interval with a 10s cooldown).
constexpr float URGENT_TEMP_HIGH_C = 38.0f;
constexpr float URGENT_SOIL_LOW_PERCENT = 20.0f;

// Pump output stays disabled until the relay pin and active level are verified.
constexpr bool PUMP_RELAY_ENABLED = false;
constexpr int PUMP_RELAY_PIN = 26;
constexpr bool PUMP_RELAY_ACTIVE_LOW = true;
