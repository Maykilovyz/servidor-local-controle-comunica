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

// Centro automatico (para nao precisar recalibrar):
// - o centro real do joystick fica perto do meio da escala do ADC;
// - um centro medido longe disso (joystick mexido ao ligar) e descartado;
// - parado perto do centro, o centro e ajustado devagar (corrige desvio);
// - empurrado e segurado numa direcao fica longe do centro, entao nunca
//   vira centro.
const int MEIO_ADC = ADC_MAX / 2;
const int LIMITE_CENTRO = 700;          // centro aceito: meio +/- 700
const int FAIXA_AJUSTE = 350;           // so ajusta parado ate 350 do centro
const int VARIACAO_PARADO = 60;         // oscilacao maxima para contar como parado
const unsigned long TEMPO_PARADO_MS = 3000;

int centroX = MEIO_ADC;
int centroY = MEIO_ADC;

void medirMedia(int &mediaX, int &mediaY, int &variacao) {
  const int amostras = 64;
  long somaX = 0, somaY = 0;
  int minX = ADC_MAX, maxX = 0, minY = ADC_MAX, maxY = 0;
  for (int i = 0; i < amostras; i++) {
    int x = analogRead(PIN_X);
    int y = analogRead(PIN_Y);
    somaX += x;
    somaY += y;
    minX = min(minX, x); maxX = max(maxX, x);
    minY = min(minY, y); maxY = max(maxY, y);
    delay(2);
  }
  mediaX = somaX / amostras;
  mediaY = somaY / amostras;
  variacao = max(maxX - minX, maxY - minY);
}

bool centroValido(int x, int y) {
  return abs(x - MEIO_ADC) <= LIMITE_CENTRO && abs(y - MEIO_ADC) <= LIMITE_CENTRO;
}

// No boot: espera a leitura ficar estavel e perto do meio (ate 3 s).
void calibrarCentro() {
  unsigned long inicio = millis();
  while (millis() - inicio < 3000) {
    int x, y, variacao;
    medirMedia(x, y, variacao);
    if (variacao <= VARIACAO_PARADO && centroValido(x, y)) {
      centroX = x;
      centroY = y;
      return;
    }
  }
  // Nao estabilizou: fica no meio da escala e o ajuste automatico corrige.
  centroX = MEIO_ADC;
  centroY = MEIO_ADC;
}

// Durante o uso: se o joystick ficar parado perto do centro por 3 s, ajusta
// o centro devagar. Tambem corrige um centro absurdo quando o joystick fica
// solto perto do meio da escala.
void ajustarCentro(int rawX, int rawY, bool sw, unsigned long agora) {
  static int refX = 0, refY = 0;
  static unsigned long paradoDesde = 0;

  bool pertoDoCentro = abs(rawX - centroX) <= FAIXA_AJUSTE && abs(rawY - centroY) <= FAIXA_AJUSTE;
  bool centroRuim = !centroValido(centroX, centroY);
  bool soltoNoMeio = centroValido(rawX, rawY);
  bool candidato = !sw && (pertoDoCentro || (centroRuim && soltoNoMeio));

  if (!candidato || abs(rawX - refX) > VARIACAO_PARADO || abs(rawY - refY) > VARIACAO_PARADO) {
    refX = rawX;
    refY = rawY;
    paradoDesde = agora;
    return;
  }
  if (agora - paradoDesde < TEMPO_PARADO_MS) return;

  if (centroRuim) {
    centroX = rawX;
    centroY = rawY;
  } else {
    // Media movel lenta: anda 1/16 do caminho a cada leitura.
    centroX += (rawX - centroX) / 16;
    centroY += (rawY - centroY) / 16;
  }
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
  delay(300);
  analogReadResolution(12);
  for (int i = 0; i < 16; i++) {
    analogRead(PIN_X);
    analogRead(PIN_Y);
  }
  calibrarCentro();
}

void loop() {
  static unsigned long ultimoEnvio = 0;
  unsigned long agora = millis();
  if (agora - ultimoEnvio >= INTERVALO_ENVIO_MS) {
    ultimoEnvio = agora;
    int rawX = analogRead(PIN_X);
    int rawY = analogRead(PIN_Y);
    int sw = digitalRead(PIN_SW) == LOW ? 1 : 0;
    ajustarCentro(rawX, rawY, sw, agora);
    int x = mapearEixo(rawX, centroX);
    int y = mapearEixo(rawY, centroY);
    Serial.printf("J,%d,%d,%d\n", x, y, sw);
  }
}
