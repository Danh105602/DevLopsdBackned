#pragma once

// Copy this file to secrets.h and fill in local device/network values.
// Do not commit secrets.h or share the generated device key.
const char* WIFI_SSID = "your-wifi-name";
const char* WIFI_PASSWORD = "your-wifi-password";
const char* API_BASE_URL = "http://192.168.1.10:5269";
const char* DEVICE_CODE = "device-code-from-admin-provisioning";
const char* DEVICE_API_KEY = "device-key-shown-once-by-admin";

// Calibrate these values from your own capacitive probe.
// Most capacitive probes read higher in dry soil and lower in wet soil.
constexpr int SOIL_DRY_RAW = 3500;
constexpr int SOIL_WET_RAW = 1500;

// Pump output stays disabled until the relay pin and active level are verified.
constexpr bool PUMP_RELAY_ENABLED = false;
constexpr int PUMP_RELAY_PIN = 26;
constexpr bool PUMP_RELAY_ACTIVE_LOW = true;
