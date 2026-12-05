#include <ArduinoJson.h>
#include <BH1750.h>
#include <DHT.h>
#include <HTTPClient.h>
#include <WiFi.h>
#include <Wire.h>
#include <time.h>

#include "secrets.h"

constexpr int SOIL_PIN = 34;
constexpr int DHT_PIN = 4;
constexpr int DHT_TYPE = DHT22;
constexpr unsigned long SAMPLE_INTERVAL_MS = 60000;
constexpr unsigned long PUMP_POLL_INTERVAL_MS = 5000;
constexpr unsigned long COMMAND_STALE_TIMEOUT_MS = 15000;

DHT dht(DHT_PIN, DHT_TYPE);
BH1750 lightMeter;
unsigned long lastSampleAt = 0;
unsigned long lastPumpPollAt = 0;
unsigned long lastPumpCommandAt = 0;
unsigned long pumpStartedAt = 0;
unsigned long pumpMaxRunMs = 300000;
bool pumpOn = false;
bool lightSensorReady = false;

void applyPump(bool on) {
  if (!PUMP_RELAY_ENABLED) return;
  pumpOn = on;
  const bool relayActive = on ? true : false;
  const uint8_t level = (relayActive != PUMP_RELAY_ACTIVE_LOW) ? HIGH : LOW;
  digitalWrite(PUMP_RELAY_PIN, level);
  if (on) pumpStartedAt = millis();
}

void pollPumpCommand() {
  if (!PUMP_RELAY_ENABLED || WiFi.status() != WL_CONNECTED) return;
  HTTPClient http;
  const String url = String(API_BASE_URL) + "/api/iot/devices/" + DEVICE_CODE + "/pump-command";
  http.setTimeout(4000);
  if (!http.begin(url)) return;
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
  Serial.println(WiFi.status() == WL_CONNECTED ? " connected" : " timed out");
}

float soilMoisturePercent() {
  const int raw = analogRead(SOIL_PIN);
  if (SOIL_DRY_RAW == SOIL_WET_RAW) return NAN;
  const float percent = 100.0f * (SOIL_DRY_RAW - raw) / (SOIL_DRY_RAW - SOIL_WET_RAW);
  return constrain(percent, 0.0f, 100.0f);
}

String newMessageId() {
  char id[40];
  snprintf(id, sizeof(id), "%llx-%lx", ESP.getEfuseMac(), millis());
  return String(id);
}

bool sendReading() {
  const String measuredAtUtc = isoUtcNow();
  if (measuredAtUtc.isEmpty()) {
    Serial.println("Clock is not synchronized; skipping sample.");
    return false;
  }

  const float temperatureC = dht.readTemperature();
  const float airHumidity = dht.readHumidity();
  const float soilMoisture = soilMoisturePercent();
  const float lightLux = lightSensorReady ? lightMeter.readLightLevel() : NAN;

  JsonDocument payload;
  payload["deviceCode"] = DEVICE_CODE;
  payload["messageId"] = newMessageId();
  payload["measuredAtUtc"] = measuredAtUtc;
  if (isfinite(temperatureC)) payload["temperatureC"] = temperatureC;
  if (isfinite(airHumidity)) payload["airHumidityPercent"] = airHumidity;
  if (isfinite(soilMoisture)) payload["soilMoisturePercent"] = soilMoisture;
  if (isfinite(lightLux) && lightLux >= 0) payload["lightLux"] = lightLux;

  String body;
  serializeJson(payload, body);
  HTTPClient http;
  const String url = String(API_BASE_URL) + "/api/iot/readings";
  if (!http.begin(url)) return false;
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Device-Key", DEVICE_API_KEY);
  const int status = http.POST(body);
  const String response = status > 0 ? http.getString() : http.errorToString(status);
  http.end();

  Serial.printf("POST telemetry: HTTP %d; %s\n", status, response.c_str());
  return status >= 200 && status < 300;
}

void setup() {
  Serial.begin(115200);
  if (PUMP_RELAY_ENABLED) {
    pinMode(PUMP_RELAY_PIN, OUTPUT);
    digitalWrite(PUMP_RELAY_PIN, PUMP_RELAY_ACTIVE_LOW ? HIGH : LOW);
  }
  analogReadResolution(12);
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
  if (PUMP_RELAY_ENABLED && millis() - lastPumpPollAt >= PUMP_POLL_INTERVAL_MS) {
    lastPumpPollAt = millis();
    pollPumpCommand();
  }
  if (pumpOn && ((millis() - lastPumpCommandAt > COMMAND_STALE_TIMEOUT_MS) || (millis() - pumpStartedAt >= pumpMaxRunMs))) applyPump(false);
  if (WiFi.status() == WL_CONNECTED && millis() - lastSampleAt >= SAMPLE_INTERVAL_MS) {
    lastSampleAt = millis();
    sendReading();
  }
  delay(250);
}
