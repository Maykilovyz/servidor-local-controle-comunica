#include <Arduino.h>

// VRx e VRy precisam de ADC: no ESP32-C3 so os GPIO 0 a 4 tem (ADC1).
// O SW e digital e foi para o 6 (8 e 9 sao pinos de boot e 20/21 sao a UART).
const int PIN_X = 0;        // VRx
const int PIN_Y = 1;        // VRy
const int PIN_SW = 6;       // SW (antes no 4)
const int PIN_VCC_JOY = 5;  // +V do joystick

const int ADC_MAX = 4095;
const int ZONA_MORTA = 150;
const unsigned long INTERVALO_ENVIO_MS = 20;

int centroX = ADC_MAX / 2;
int centroY = ADC_MAX / 2;

void calibrarCentro() {
  const int amostras = 32;
  long somaX = 0;
  long somaY = 0;
  for (int i = 0; i < amostras; i++) {
    somaX += analogRead(PIN_X);
    somaY += analogRead(PIN_Y);
    delay(5);
  }
  centroX = somaX / amostras;
  centroY = somaY / amostras;
}

int mapearEixo(int leituraAdc, int centro) {
  int desvio = leituraAdc - centro;
  if (abs(desvio) < ZONA_MORTA) return 0;
  int alcance = min(centro, ADC_MAX - centro);
  if (alcance <= ZONA_MORTA) return 0;
  desvio = constrain(desvio, -alcance, alcance);
  return map(desvio, -alcance, alcance, -1000, 1000);
}

void setup() {
  Serial.begin(115200);
  pinMode(PIN_SW, INPUT_PULLUP);
  pinMode(PIN_VCC_JOY, OUTPUT);
  digitalWrite(PIN_VCC_JOY, HIGH);
  delay(100);
  analogReadResolution(12);
  calibrarCentro();
}

void loop() {
  static unsigned long ultimoEnvio = 0;
  unsigned long agora = millis();
  if (agora - ultimoEnvio >= INTERVALO_ENVIO_MS) {
    ultimoEnvio = agora;
    int x = mapearEixo(analogRead(PIN_X), centroX);
    int y = mapearEixo(analogRead(PIN_Y), centroY);
    int sw = digitalRead(PIN_SW) == LOW ? 1 : 0;
    Serial.printf("J,%d,%d,%d\n", x, y, sw);
  }
}
