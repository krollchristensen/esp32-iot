
const express = require("express");

const app = express();

// Gør det muligt at modtage JSON fra ESP32 og browseren
app.use(express.json());

// --------------------------------------------------
// 1. Variabler til systemets tilstand
// --------------------------------------------------

// Den seneste måling fra DHT11
let sensor = {
    temperature: null,
    humidity: null
};

// Styring kan være "auto" eller "manual"
let mode = "auto";

// Aktuel RGB-farve på ESP32
// Vi bruger max 30 for at begrænse lysstyrken
let rgb = {
    red: 0,
    green: 0,
    blue: 0
};

// --------------------------------------------------
// 2. Automatisk temperaturstyring
// --------------------------------------------------

// Node.js bestemmer farven ud fra temperaturen
function getTemperatureColor(temperature) {

    // Under 20 grader: blå
    if (temperature < 20) {
        return { red: 0, green: 0, blue: 30 };
    }

    // Fra 20 til og med 25 grader: grøn
    if (temperature <= 25) {
        return { red: 0, green: 30, blue: 0 };
    }

    // Over 25 grader: rød
    return { red: 30, green: 0, blue: 0 };
}

// --------------------------------------------------
// 3. ESP32 sender temperatur og luftfugtighed
// --------------------------------------------------

app.post("/api/sensor", (req, res) => {

    // Modtag målingen som JSON
    const { temperature, humidity } = req.body ?? {};

    // Kontrollér at begge værdier er tal
    if (!Number.isFinite(temperature) ||
        !Number.isFinite(humidity)) {
        return res.status(400).json({
            error: "Ugyldige sensordata"
        });
    }

    // Gem den seneste måling
    sensor = { temperature, humidity };

    console.log("Ny sensormåling:", sensor);

    // Ved automatisk styring opdateres RGB-farven
    if (mode === "auto") {
        rgb = getTemperatureColor(temperature);
        console.log("Automatisk RGB:", rgb);
    }

    // Bekræft at data er modtaget
    res.json({ ok: true });
});

// --------------------------------------------------
// 4. ESP32 henter RGB-farven
// --------------------------------------------------

// ESP32 kalder denne adresse cirka hvert 2. sekund
app.get("/api/rgb", (req, res) => {
    res.json(rgb);
});

// --------------------------------------------------
// 5. Manuel RGB-styring fra websiden
// --------------------------------------------------

app.post("/api/rgb", (req, res) => {

    const { red, green, blue } = req.body ?? {};

    // Kontrollér RGB-værdierne
    const values = [red, green, blue];

    if (!values.every(value =>
        Number.isInteger(value) &&
        value >= 0 &&
        value <= 255
    )) {
        return res.status(400).json({
            error: "RGB skal være heltal fra 0 til 255"
        });
    }

    // Når en farveknap bruges, skifter vi til manuel
    mode = "manual";

    // Gem farven, så ESP32 kan hente den
    rgb = { red, green, blue };

    console.log("Manuel RGB:", rgb);

    res.json({ mode, rgb });
});

// --------------------------------------------------
// 6. Skift tilbage til automatisk styring
// --------------------------------------------------

app.post("/api/auto", (req, res) => {

    // Aktivér automatisk tilstand
    mode = "auto";

    // Beregn farven ud fra den seneste temperatur
    if (sensor.temperature !== null) {
        rgb = getTemperatureColor(sensor.temperature);
    } else {
        // Ingen måling endnu: sluk LED
        rgb = { red: 0, green: 0, blue: 0 };
    }

    console.log("Automatisk styring aktiveret:", rgb);

    res.json({ mode, rgb });
});

// --------------------------------------------------
// 7. API til at hente sensormålinger og status
// --------------------------------------------------

app.get("/api/sensor", (req, res) => {
    res.json(sensor);
});

app.get("/api/status", (req, res) => {

    // Browseren bruger dette endpoint til at
    // opdatere temperatur, tilstand og farve
    res.json({
        mode,
        sensor,
        rgb
    });
});

// --------------------------------------------------
// 8. Webside
// --------------------------------------------------

app.get("/", (req, res) => {

    res.send(`
<!DOCTYPE html>
<html lang="da">

<head>
  <meta charset="UTF-8">
  <title>ESP32-S3 IoT</title>

  <style>
    body {
      font-family: Arial, sans-serif;
      max-width: 650px;
      margin: 40px auto;
      padding: 20px;
    }

    .info {
      background: #f3f5f7;
      padding: 20px;
      border-radius: 10px;
      margin-bottom: 20px;
    }

    button {
      padding: 14px 20px;
      margin: 5px;
      cursor: pointer;
      border: 1px solid #bbb;
      border-radius: 6px;
      background: #f5f5f5;
    }

    button:hover {
      background: #e0e0e0;
    }

    button.active {
      background: #d3e6fb;
      border-color: #397ac2;
    }

    /* Farvecirkel, der viser LED'ens farve */
    #colorPreview {
      width: 45px;
      height: 45px;
      border-radius: 50%;
      background: black;
      display: inline-block;
      vertical-align: middle;
      border: 1px solid #aaa;
      margin-left: 10px;
    }

    #colorName {
      font-weight: bold;
    }
  </style>
</head>

<body>

  <h1>ESP32-S3 IoT</h1>

  <div class="info">
    <h2>Sensor</h2>

    <p>
      Temperatur:
      <strong><span id="temp">--</span> °C</strong>
    </p>

    <p>
      Luftfugtighed:
      <strong><span id="humidity">--</span> %</strong>
    </p>
  </div>

  <div class="info">
    <h2>Intern RGB-LED</h2>

    <p>
      Styring:
      <strong><span id="mode">--</span></strong>
    </p>

    <p>
      Aktuel farve:
      <span id="colorPreview"></span>
      <span id="colorName">Slukket</span>
    </p>
  </div>

  <h3>Manuel styring</h3>

  <button onclick="setRGB(30,0,0)">Rød</button>
  <button onclick="setRGB(0,30,0)">Grøn</button>
  <button onclick="setRGB(0,0,30)">Blå</button>
  <button onclick="setRGB(0,0,0)">Sluk</button>

  <h3>Automatisk styring</h3>

  <button id="autoButton" onclick="setAuto()">
    Automatisk temperaturstyring
  </button>

  <p id="message"></p>

  <script>

    // --------------------------------------------
    // 9. Manuel styring af RGB
    // --------------------------------------------

    async function setRGB(red, green, blue) {

      try {
        // Send farven til Node.js med HTTP POST
        const response = await fetch('/api/rgb', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ red, green, blue })
        });

        if (!response.ok) {
          throw new Error('Kunne ikke ændre farve');
        }

        // Opdater siden straks efter ændringen
        await updateStatus();

        document.getElementById('message').textContent =
          'Manuel styring aktiveret';

      } catch (error) {
        document.getElementById('message').textContent =
          error.message;
      }
    }

    // --------------------------------------------
    // 10. Aktivér automatisk temperaturstyring
    // --------------------------------------------

    async function setAuto() {

      try {
        await fetch('/api/auto', {
          method: 'POST'
        }).then(response => {
          if (!response.ok) {
            throw new Error('Kunne ikke aktivere automatisk styring');
          }
        });

        await updateStatus();

        document.getElementById('message').textContent =
          'Automatisk temperaturstyring aktiveret';

      } catch (error) {
        document.getElementById('message').textContent =
          error.message;
      }
    }

    // --------------------------------------------
    // 11. Hent status fra Node.js
    // --------------------------------------------

    async function updateStatus() {

      try {
        const response = await fetch('/api/status');

        if (!response.ok) {
          throw new Error('Kunne ikke hente status');
        }

        const data = await response.json();

        // Vis målinger fra DHT11
        document.getElementById('temp').textContent =
          data.sensor.temperature ?? '--';

        document.getElementById('humidity').textContent =
          data.sensor.humidity ?? '--';

        // Vis om styringen er manuel eller automatisk
        document.getElementById('mode').textContent =
          data.mode === 'auto' ? 'Automatisk' : 'Manuel';

        document.getElementById('autoButton')
          .classList.toggle('active', data.mode === 'auto');

        // Hent ESP32's RGB-værdier
        const { red, green, blue } = data.rgb;

        // ESP32 bruger lysstyrke 0-30.
        // Browseren bruger 0-255.
        //
        // Vi skalerer derfor farven til fuld lysstyrke
        // på websiden uden at ændre ESP32's farve.

        const maxValue = Math.max(red, green, blue);

        let screenRed = 0;
        let screenGreen = 0;
        let screenBlue = 0;

        if (maxValue > 0) {
          const scale = 255 / maxValue;

          screenRed = Math.round(red * scale);
          screenGreen = Math.round(green * scale);
          screenBlue = Math.round(blue * scale);
        }

        // Opdater farvecirklen på websiden
        const preview =
          document.getElementById('colorPreview');

        preview.style.backgroundColor =
          'rgb(' +
          screenRed + ',' +
          screenGreen + ',' +
          screenBlue + ')';

        // Vis også farvens navn
        let colorName = 'Slukket';

        if (maxValue > 0) {
          if (red >= green && red >= blue) {
            colorName = 'Rød';
          } else if (green >= red && green >= blue) {
            colorName = 'Grøn';
          } else {
            colorName = 'Blå';
          }
        }

        document.getElementById('colorName')
          .textContent = colorName;

      } catch (error) {
        console.error('Fejl ved opdatering:', error);
      }
    }

    // --------------------------------------------
    // 12. Opdater websiden automatisk
    // --------------------------------------------

    // Hent status ved indlæsning
    updateStatus();

    // Hent ny status hvert 2. sekund
    setInterval(updateStatus, 2000);

  </script>

</body>
</html>
  `);
});

// --------------------------------------------------
// 13. Start Node.js-serveren
// --------------------------------------------------

app.listen(3000, "0.0.0.0", () => {
    console.log("ESP32-server startet på port 3000");
});
