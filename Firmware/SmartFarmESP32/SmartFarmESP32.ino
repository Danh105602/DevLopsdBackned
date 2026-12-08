#include <ArduinoJson.h>
#include <BH1750.h>
#include <DHT.h>
#include <HTTPClient.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <Wire.h>
#include <time.h>

#include "secrets.h"

// Always use an ADC1 pin (GPIO 32-39) for analog soil moisture while Wi-Fi is active.
constexpr int SOIL_PIN = 34;
constexpr int DHT_PIN = 4;
constexpr int DHT_TYPE = DHT22;

constexpr unsigned long SENSOR_READ_INTERVAL_MS = 3000;
constexpr unsigned long SAMPLE_INTERVAL_MS = 30000;
constexpr unsigned long URGENT_COOLDOWN_MS = 10000;
constexpr unsigned long PUMP_POLL_INTERVAL_MS = 5000;
constexpr unsigned long COMMAND_STALE_TIMEOUT_MS = 15000;
constexpr unsigned long TELEMETRY_HTTP_TIMEOUT_MS = 15000;
constexpr unsigned long PUMP_HTTP_TIMEOUT_MS = 8000;

DHT dht(DHT_PIN, DHT_TYPE);
BH1750 lightMeter;

unsigned long lastSensorReadAt = 0;
unsigned long lastSampleAt = 0;
unsigned long lastPumpPollAt = 0;
unsigned long lastPumpCommandAt = 0;
unsigned long pumpStartedAt = 0;
unsigned long pumpMaxRunMs = 300000;
uint32_t messageSequence = 0;
bool hasSentSample = false;
bool pumpOn = false;
bool lightSensorReady = false;

float round1(float value) {
  return roundf(value * 10.0f) / 10.0f;
}

bool beginHttpRequest(HTTPClient& http, WiFiClient& plainClient, WiFiClientSecure& secureClient, const String& url, unsigned long timeoutMs) {
  http.setTimeout(timeoutMs);
  http.setFollowRedirects(HTTPC_STRICT_FOLLOW_REDIRECTS);
  if (url.startsWith("https://")) {
    if (API_ROOT_CA != nullptr) {
      secureClient.setCACert(API_ROOT_CA);
    } else if (ALLOW_INSECURE_TLS) {
      secureClient.setInsecure();
    }
    return http.begin(secureClient, url);
  }
  return http.begin(plainClient, url);
}

void applyPump(bool on) {
  if (!PUMP_RELAY_ENABLED) return;
  pumpOn = on;
  const uint8_t level = (on != PUMP_RELAY_ACTIVE_LOW) ? HIGH : LOW;
  digitalWrite(PUMP_RELAY_PIN, level);
  if (on) pumpStartedAt = millis();
}

void pollPumpCommand() {
  if (!PUMP_RELAY_ENABLED || WiFi.status() != WL_CONNECTED) return;

  WiFiClient plainClient;
  WiFiClientSecure secureClient;
  HTTPClient http;
  const String url = String(API_BASE_URL) + "/api/iot/devices/" + DEVICE_CODE + "/pump-command";
  if (!beginHttpRequest(http, plainClient, secureClient, url, PUMP_HTTP_TIMEOUT_MS)) return;

  http.addHeader("X-Device-Key", DEVICE_API_KEY);
  const int status = http.GET();
  if (status >= 200 && status < 300) {
    JsonDocument command;
    const DeserializationError error = deserializeJson(command, http.getString());
    if (!error) {
      const bool shouldRun = command["pumpOn"] | false;
      const bool emergency = command["emergencyStopped"] | true;
      pumpMaxRunMs = (command["maxRunSeconds"] | 300UL) * 1000UL;
      lastPumpCommandAt = millis();
      if (emergency || !shouldRun) applyPump(false);
      else if (!pumpOn) applyPump(true);
    }
  }
  http.end();
}

String isoUtcNow() {
  struct tm timeInfo;
  if (!getLocalTime(&timeInfo, 1000)) return "";
  char buffer[25];
  strftime(buffer, sizeof(buffer), "%Y-%m-%dT%H:%M:%SZ", &timeInfo);
  return String(buffer);
}

void connectWifi() {
  if (WiFi.status() == WL_CONNECTED) return;
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  Serial.print("Connecting to Wi-Fi");
  const unsigned long started = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - started < 20000) {
    delay(400);
    Serial.print('.');
  }
  Serial.println(WiFi.status() == WL_CONNECTED ? (" connected (" + WiFi.localIP().toString() + ")") : " timed out");
}

float soilMoisturePercent() {
  const int raw = analogRead(SOIL_PIN);
  if (SOIL_DRY_RAW == SOIL_WET_RAW) return NAN;
  const float percent = 100.0f * (SOIL_DRY_RAW - raw) / (SOIL_DRY_RAW - SOIL_WET_RAW);
  return constrain(percent, 0.0f, 100.0f);
}

String newMessageId() {
  char id[48];
  snprintf(id, sizeof(id), "%llx-%lx-%lu", ESP.getEfuseMac(), millis(), ++messageSequence);
  return String(id);
}

bool sendReading(float temperatureC, float airHumidity, float soilMoisture, float lightLux, bool urgent) {
  const String measuredAtUtc = isoUtcNow();
  if (measuredAtUtc.isEmpty()) {
    Serial.println("Clock is not synchronized; skipping sample.");
    return false;
  }

  JsonDocument payload;
  payload["deviceCode"] = DEVICE_CODE;
  payload["messageId"] = newMessageId();
  payload["measuredAtUtc"] = measuredAtUtc;

  bool hasMetric = false;
  if (isfinite(temperatureC)) {
    payload["temperatureC"] = round1(temperatureC);
    hasMetric = true;
  }
  if (isfinite(airHumidity)) {
    payload["airHumidityPercent"] = round1(airHumidity);
    hasMetric = true;
  }
  if (isfinite(soilMoisture)) {
    payload["soilMoisturePercent"] = round1(soilMoisture);
    hasMetric = true;
  }
  if (isfinite(lightLux) && lightLux >= 0.0f) {
    payload["lightLux"] = round1(lightLux);
    hasMetric = true;
  }

  if (!hasMetric) {
    Serial.println("No valid sensor readings; skipping sample.");
    return false;
  }

  String body;
  serializeJson(payload, body);

  WiFiClient plainClient;
  WiFiClientSecure secureClient;
  HTTPClient http;
  const String url = String(API_BASE_URL) + "/api/iot/readings";
  if (!beginHttpRequest(http, plainClient, secureClient, url, TELEMETRY_HTTP_TIMEOUT_MS)) {
    Serial.println("Failed to initialize HTTP client.");
    return false;
  }

  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Device-Key", DEVICE_API_KEY);
  const int status = http.POST(body);
  const String response = status > 0 ? http.getString() : http.errorToString(status);
  http.end();

  Serial.printf("POST telemetry (%s): HTTP %d; %s\n", urgent ? "URGENT" : "REGULAR", status, response.c_str());
  return status >= 200 && status < 300;
}

void setup() {
  Serial.begin(115200);
  if (PUMP_RELAY_ENABLED) {
    pinMode(PUMP_RELAY_PIN, OUTPUT);
    digitalWrite(PUMP_RELAY_PIN, PUMP_RELAY_ACTIVE_LOW ? HIGH : LOW);
  }

  analogReadResolution(12);
  pinMode(SOIL_PIN, INPUT);
  dht.begin();
  Wire.begin();
  lightSensorReady = lightMeter.begin(BH1750::CONTINUOUS_HIGH_RES_MODE);
  Serial.printf("BH1750: %s\n", lightSensorReady ? "ready" : "not detected");

  connectWifi();
  configTime(0, 0, "pool.ntp.org", "time.nist.gov");
  struct tm timeInfo;
  while (!getLocalTime(&timeInfo, 1000)) {
    Serial.println("Waiting for UTC clock synchronization...");
    delay(1000);
  }
}

void loop() {
  connectWifi();
  const unsigned long now = millis();

  if (PUMP_RELAY_ENABLED && now - lastPumpPollAt >= PUMP_POLL_INTERVAL_MS) {
    lastPumpPollAt = now;
    pollPumpCommand();
  }

  if (pumpOn && ((now - lastPumpCommandAt > COMMAND_STALE_TIMEOUT_MS) || (now - pumpStartedAt >= pumpMaxRunMs))) {
    applyPump(false);
  }

  if (WiFi.status() == WL_CONNECTED && (now - lastSensorReadAt >= SENSOR_READ_INTERVAL_MS || !hasSentSample)) {
    lastSensorReadAt = now;

    const float temperatureC = dht.readTemperature();
    const float airHumidity = dht.readHumidity();
    const float soilMoisture = soilMoisturePercent();
    const float lightLux = lightSensorReady ? lightMeter.readLightLevel() : NAN;

    const bool isUrgent =
      (isfinite(temperatureC) && temperatureC > URGENT_TEMP_HIGH_C) ||
      (isfinite(soilMoisture) && soilMoisture < URGENT_SOIL_LOW_PERCENT);

    const bool dueRegular = !hasSentSample || (now - lastSampleAt >= SAMPLE_INTERVAL_MS);
    const bool dueUrgent = isUrgent && (!hasSentSample || (now - lastSampleAt >= URGENT_COOLDOWN_MS));

    if (dueRegular || dueUrgent) {
      if (sendReading(temperatureC, airHumidity, soilMoisture, lightLux, isUrgent)) {
        lastSampleAt = now;
        hasSentSample = true;
      }
    }
  }

  delay(250);
}
