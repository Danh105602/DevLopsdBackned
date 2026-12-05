# SmartFarm ESP32 telemetry

This sketch sends soil moisture, DHT22 temperature/humidity, and BH1750 illuminance to the existing `POST /api/iot/readings` endpoint. It uses the existing device provisioning flow and `X-Device-Key`; it does not create or provision a sensor record itself.

## Setup

1. Provision a sensor device for the target field in the SmartFarm IoT screen and copy its device code/key.
2. Copy `secrets.example.h` to `secrets.h`, then set Wi-Fi, API address, device credentials, and calibrated dry/wet ADC readings. `secrets.h` is ignored by Git.
3. Install the Arduino libraries **ArduinoJson**, **BH1750**, and **DHT sensor library**; select an ESP32 board and upload `SmartFarmESP32.ino`.
4. Ensure the ESP32 can reach the backend address. For local development, use the computer's LAN IP rather than `localhost`.

Default pins are configurable at the top of the sketch: capacitive soil probe ADC GPIO 34, DHT22 data GPIO 4, and BH1750 I²C on the board's default SDA/SCL pins. Check the exact ESP32 board pinout and sensor voltage requirements before wiring. Soil moisture percentages need calibration for the probe and soil being used.

Samples are sent every 60 seconds with a UTC timestamp and unique message ID. Missing DHT22/BH1750 readings are omitted; the backend accepts any non-empty combination of supported metrics.

The pump relay output stays disabled by default. After verifying the relay pin and active level against the actual board, set `PUMP_RELAY_ENABLED`, `PUMP_RELAY_PIN`, and `PUMP_RELAY_ACTIVE_LOW` in the local `secrets.h`. When enabled, the ESP32 polls the authenticated backend pump-command endpoint every five seconds and locally turns the relay off if commands become stale or the maximum run time elapses. Confirm relay and pump power wiring before enabling this output.
