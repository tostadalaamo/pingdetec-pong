
var canvas = document.querySelector("canvas");
var ctx = canvas.getContext("2d");

canvas.style.background = "black";

var DocWidth;
var DocHeight;

let dirX = true;
let dirY = true;

var Pad1YPos;
var Pad2YPos;

var Score1 = 0;
var Score2 = 0;

var RequestFrame = false;

let gameOver = false;

let serialBuffer = "";

// ---- Conexión con la ESP32 (potenciómetros) ----
const ADC_MAX = 4095;      // ADC de 12 bits
const PAD_HALF = 50;       // mitad del alto de la paleta (100 / 2)
const SUAVIZADO = 0.35;    // 0-1: más alto = responde más rápido, más bajo = más suave
const POLL_MS = 30;        // pausa entre consultas a /update
const MAX_FALLOS = 5;      // errores seguidos antes de desconectar

let conectado = false;
let lastReset = 0;

function canvasSetup() {
    DocHeight = window.innerHeight;
    DocWidth = window.innerWidth;

    canvas.width = DocWidth;
    canvas.height = DocHeight;

    Pad1YPos = DocHeight / 2;
    Pad2YPos = DocHeight / 2;

    escenario();
}

canvasSetup();

window.onresize = canvasSetup;

class Obj {

    constructor(x, y, radius, height) {

        this.color = "white";
        this.x = x;
        this.y = y;
        this.radius = radius;
        this.height = height;
        this.speed = 8;
    }

    drawBall() {

        ctx.beginPath();
        ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
        ctx.fillStyle = this.color;
        ctx.fill();
        ctx.closePath();
    }

    drawPad() {

        ctx.fillStyle = this.color;
        ctx.fillRect(this.x, this.y - this.height / 2, this.radius, this.height);
    }

    moveBall() {

        if (dirX) this.x += this.speed;
        else this.x -= this.speed;

        if (dirY) this.y += this.speed;
        else this.y -= this.speed;

        if (this.y + this.radius >= DocHeight) dirY = false;
        if (this.y - this.radius <= 0) dirY = true;

        // puntuaciones//

        if (this.x - this.radius > DocWidth) {
            Score1++;
            ResetBall();
            return;
        }

        if (this.x + this.radius < 0) {
            Score2++;
            ResetBall();
            return;
        }

        checkCollision(this);

        escenario();
        this.drawBall();

        document.querySelector("#Player1").innerHTML = Score1;
        document.querySelector("#Player2").innerHTML = Score2;

        CheckWinner();
    }
}

function DrawPads() {
    var Pad1 = new Obj(50, Pad1YPos, 25, 100);
    var Pad2 = new Obj(DocWidth - 75, Pad2YPos, 25, 100);

    Pad1.drawPad();
    Pad2.drawPad();
}

function escenario() {

    ctx.clearRect(0, 0, DocWidth, DocHeight);

    ctx.fillStyle = "white";
    ctx.fillRect(DocWidth / 2 - 5, 0, 10, DocHeight);

    DrawPads();
}


function conectarESP32() {

    if (conectado) {
        conectado = false;
        return;
    }

    conectado = true;
    lastReset = 0;
    leerPotenciometros();
}

async function leerPotenciometros() {

    let fallos = 0;

    while (conectado) {

        try {

            const resp = await fetch("/update", { cache: "no-store" });
            if (!resp.ok) throw new Error("HTTP " + resp.status);

            const datos = new URLSearchParams(await resp.text());

            const p1 = parseInt(datos.get("p1"));
            const p2 = parseInt(datos.get("p2"));
            const reset = parseInt(datos.get("reset"));

            // Esto del suavizado no es obligatorio, pero ayuda a que se sienta mejor el movimiento
            if (!isNaN(p1)) Pad1YPos += (adcToY(p1) - Pad1YPos) * SUAVIZADO;
            if (!isNaN(p2)) Pad2YPos += (adcToY(p2) - Pad2YPos) * SUAVIZADO;

            // En el código que pasaste no estás revisando el pulsador
            if (reset === 1 && lastReset === 0) ReiniciarPartida();
            if (!isNaN(reset)) lastReset = reset;

            // Si la bola está quieta nadie redibuja, así que lo hacemos acá
            if (!RequestFrame) {
                escenario();
                if (!gameOver) new Obj(DocWidth / 2, DocHeight / 2, 10).drawBall();
            }

            fallos = 0;

        } catch (error) {

            console.error(error);
            fallos++;

            if (fallos >= MAX_FALLOS) {
                conectado = false;
                document.querySelector(".switch input").checked = false;
                alert("Error al conectar la ESP32. ¿Estás en la red Indetec-2026?");
                return;
            }
        }

        // Por último, esperamos un momento antes de volver a hacer una nueva petición
        await new Promise(r => setTimeout(r, POLL_MS));
    }
}

function StartGame() {

    if (RequestFrame || gameOver) return;

    var ball = new Obj(DocWidth / 2, DocHeight / 2, 10);

    dirX = direccionAzar();
    dirY = direccionAzar();

    RequestFrame = true;

    MoveBallLoop(ball);
}
//forma de iniciar el juego de manera temporal

document.addEventListener("keydown", (e) => {

    if (e.key === "Enter") StartGame();

});

canvas.onclick = StartGame;

function MoveBallLoop(ball) {

    if (!RequestFrame) return;

    ball.moveBall();

    if (RequestFrame) {
        requestAnimationFrame(() => { MoveBallLoop(ball); });
    }
}

function ResetBall() {

    RequestFrame = false;

    escenario();

    var ball = new Obj(DocWidth / 2, DocHeight / 2, 10);

    ball.drawBall();

    document.querySelector("#Player1").innerHTML = Score1;
    document.querySelector("#Player2").innerHTML = Score2;

    CheckWinner();
}

function checkCollision(ball) {
    //colisiones de los pads

    if (!dirX && ball.x - ball.radius <= 75 && ball.x - ball.radius >= 65 && ball.y + ball.radius >= Pad1YPos - 50 && ball.y - ball.radius <= Pad1YPos + 50) {
        dirX = true;
    }

    if (dirX && ball.x + ball.radius >= DocWidth - 75 && ball.x + ball.radius <= DocWidth - 65 && ball.y + ball.radius >= Pad2YPos - 50 && ball.y - ball.radius <= Pad2YPos + 50) {
        dirX = false;
    }
}

//comprueba ganador
function CheckWinner() {

    if (Score1 >= 10 || Score2 >= 10) {

        RequestFrame = false;
        gameOver = true;

        document.querySelector(".la_tablita").style.display = "none";
        document.querySelector("#quiengano").style.display = "block";
        document.querySelector("#WinPlayerId").innerHTML = Score1 >= 10 ? 1 : 2;
    }
}

function direccionAzar() {

    return Boolean(Math.floor(Math.random() * 2));
}

function ReiniciarPartida() {

    RequestFrame = false;

    Score1 = 0;
    Score2 = 0;

    gameOver = false;

    dirX = true;
    dirY = true;

    document.querySelector("#Player1").innerHTML = 0;
    document.querySelector("#Player2").innerHTML = 0;

    document.querySelector(".la_tablita").style.display = "grid";
    document.querySelector("#quiengano").style.display = "none";

    escenario();

    var ball = new Obj(DocWidth / 2, DocHeight / 2, 10);
    ball.drawBall();
}

