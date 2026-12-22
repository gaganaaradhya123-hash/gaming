import {
    FilesetResolver,
    HandLandmarker
} from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/vision_bundle.mjs";


// ========================================
// 1. GET HTML ELEMENTS
// ========================================

const video = document.getElementById("webcam");
const canvas = document.getElementById("handCanvas");
const ctx = canvas.getContext("2d");

const startButton = document.getElementById("startButton");
const stopButton = document.getElementById("stopButton");

const statusText = document.getElementById("status");

const gameArea = document.getElementById("gameArea");
const character = document.getElementById("character");
const apple = document.getElementById("apple");
const scoreDisplay = document.getElementById("score");


// ========================================
// 2. GAME VARIABLES
// ========================================

let handLandmarker = null;
let cameraStream = null;
let animationFrameId = null;

let score = 0;
let isRunning = false;

let previousPinch = false;
let lastEatTime = 0;

let characterX = 15;
let characterY = 50;


// ========================================
// 3. MEDIAPIPE HAND CONNECTIONS
// ========================================

const handConnections = [
    [0, 1], [1, 2], [2, 3], [3, 4],
    [0, 5], [5, 6], [6, 7], [7, 8],
    [5, 9], [9, 10], [10, 11], [11, 12],
    [9, 13], [13, 14], [14, 15], [15, 16],
    [13, 17], [17, 18], [18, 19], [19, 20],
    [0, 17]
];


// ========================================
// 4. LOAD MEDIAPIPE MODEL
// ========================================

async function loadHandModel() {

    statusText.textContent = "Loading hand detection model...";

    const vision = await FilesetResolver.forVisionTasks(
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm"
    );

    handLandmarker = await HandLandmarker.createFromOptions(
        vision,
        {
            baseOptions: {
                modelAssetPath:
                    "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",

                delegate: "CPU"
            },

            runningMode: "VIDEO",
            numHands: 2
        }
    );

    statusText.textContent = "Hand detection model loaded!";
}


// ========================================
// 5. START WEBCAM
// ========================================

async function startGame() {

    if (isRunning) return;

    try {

        startButton.disabled = true;

        if (!handLandmarker) {
            await loadHandModel();
        }

        cameraStream = await navigator.mediaDevices.getUserMedia({
            video: {
                facingMode: "user",
                width: { ideal: 640 },
                height: { ideal: 480 }
            },
            audio: false
        });

        video.srcObject = cameraStream;

        await new Promise(resolve => {
            video.onloadedmetadata = resolve;
        });

        await video.play();

        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;

        isRunning = true;

        stopButton.disabled = false;

        statusText.textContent =
            "Camera started. Show both hands to the camera!";

        detectHands();

    } catch (error) {

        console.error("Camera error:", error);

        statusText.textContent =
            "Could not start camera. Check camera permission and connection.";

        startButton.disabled = false;
        stopButton.disabled = true;
    }
}


// ========================================
// 6. DRAW HAND LANDMARKS
// ========================================

function drawHands(landmarks, label) {

    // Draw connections between hand landmarks

    ctx.strokeStyle = "#00E5FF";
    ctx.lineWidth = 3;

    for (const [start, end] of handConnections) {

        const point1 = landmarks[start];
        const point2 = landmarks[end];

        ctx.beginPath();

        ctx.moveTo(
            point1.x * canvas.width,
            point1.y * canvas.height
        );

        ctx.lineTo(
            point2.x * canvas.width,
            point2.y * canvas.height
        );

        ctx.stroke();
    }

    // Draw landmark points

    for (const point of landmarks) {

        ctx.beginPath();

        ctx.arc(
            point.x * canvas.width,
            point.y * canvas.height,
            4,
            0,
            Math.PI * 2
        );

        ctx.fillStyle = "#FFD54F";
        ctx.fill();
    }

    // Display hand name

    const wrist = landmarks[0];

    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 20px Arial";

    ctx.fillText(
        label,
        wrist.x * canvas.width,
        wrist.y * canvas.height - 15
    );
}


// ========================================
// 7. FIND PALM POSITION
// ========================================

function getPalmBounds(landmarks) {

    // Palm landmarks: wrist and finger base joints

    const palmPoints = [
        landmarks[0],
        landmarks[5],
        landmarks[9],
        landmarks[13],
        landmarks[17]
    ];

    const xs = palmPoints.map(point => point.x);
    const ys = palmPoints.map(point => point.y);

    return {

        minX: Math.min(...xs),
        maxX: Math.max(...xs),

        minY: Math.min(...ys),
        maxY: Math.max(...ys)
    };
}


// ========================================
// 8. MOVE CHARACTER USING RIGHT INDEX
// ========================================


function moveCharacter(leftPalm, rightHand) {

    const bounds = getPalmBounds(leftPalm);

    // Right index fingertip
    const finger = rightHand[8];

    // Give the palm control area some extra space
    const paddingX = (bounds.maxX - bounds.minX) * 0.40;
    const paddingY = (bounds.maxY - bounds.minY) * 0.40;

    const minX = bounds.minX - paddingX;
    const maxX = bounds.maxX + paddingX;

    const minY = bounds.minY - paddingY;
    const maxY = bounds.maxY + paddingY;

    const isOverPalm =
        finger.x >= minX &&
        finger.x <= maxX &&
        finger.y >= minY &&
        finger.y <= maxY;

    if (!isOverPalm) {
        return false;
    }

    // Convert fingertip position to palm-relative coordinates
    let relativeX = (finger.x - minX) / (maxX - minX);
    let relativeY = (finger.y - minY) / (maxY - minY);

    relativeX = 1 - relativeX;

    const targetX = 5 + relativeX * 90;
    const targetY = 5 + relativeY * 90;

    // Smooth movement
    characterX += (targetX - characterX) * 0.25;
    characterY += (targetY - characterY) * 0.25;

    character.style.left = characterX + "%";
    character.style.top = characterY + "%";

    return true;
}

// ========================================
// 10. CHECK CHARACTER AND APPLE COLLISION
// ========================================

function checkAppleCollision() {

    const characterRect = character.getBoundingClientRect();
    const appleRect = apple.getBoundingClientRect();

    const characterCenterX =
        characterRect.left + characterRect.width / 2;

    const characterCenterY =
        characterRect.top + characterRect.height / 2;

    const appleCenterX =
        appleRect.left + appleRect.width / 2;

    const appleCenterY =
        appleRect.top + appleRect.height / 2;

    const distance = Math.hypot(
        characterCenterX - appleCenterX,
        characterCenterY - appleCenterY
    );

    if (distance < 65) {

        score++;

        scoreDisplay.textContent = score;

        apple.style.left =
            (15 + Math.random() * 70) + "%";

        apple.style.top =
            (15 + Math.random() * 70) + "%";

        statusText.textContent = "Yummy! Apple eaten! 🍎";
    }
}
function detectSnap(rightHand) {

    const thumb = rightHand[4];
    const middle = rightHand[12];

    const indexBase = rightHand[5];
    const pinkyBase = rightHand[17];

    const palmWidth = Math.hypot(
        indexBase.x - pinkyBase.x,
        indexBase.y - pinkyBase.y
    );

    const fingerDistance = Math.hypot(
        thumb.x - middle.x,
        thumb.y - middle.y
    );

    const isPinched = fingerDistance < palmWidth * 0.25;

    const justPinched =
        isPinched && !detectSnap.wasPinched;

    detectSnap.wasPinched = isPinched;

    if (justPinched) {

        const now = performance.now();

        if (now - (detectSnap.lastEatTime || 0) > 650) {

            detectSnap.lastEatTime = now;

            checkAppleCollision();
        }
    }
}

detectSnap.wasPinched = false;
detectSnap.lastEatTime = 0;

// ========================================
// 11. DETECT BOTH HANDS
// ========================================

function detectHands() {

    if (!isRunning) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const results = handLandmarker.detectForVideo(
        video,
        performance.now()
    );

    let leftPalm = null;
    let rightHand = null;

    if (results.landmarks && results.landmarks.length > 0) {

        for (
            let i = 0;
            i < results.landmarks.length;
            i++
        ) {

            const landmarks = results.landmarks[i];

            const handedness =
                results.handedness[i][0].categoryName;

            // The webcam video is not mirrored internally.
            // Swap MediaPipe's selfie-assumed label.

            const actualHand =handedness;

            drawHands(landmarks, actualHand + " hand");

            if (actualHand === "Left") {
                leftPalm = landmarks;
            }

            if (actualHand === "Right") {
                rightHand = landmarks;
            }
        }
    }
    if (leftPalm && rightHand) {

    const fingerOnPalm = moveCharacter(leftPalm, rightHand);

    if (fingerOnPalm) {

        statusText.textContent =
            "Finger is inside the control palm area!";

    } else {

        statusText.textContent =
            "Both hands detected, but your right fingertip is outside the control area.";

    }

    detectSnap(rightHand);

        }else if (leftPalm) {

        statusText.textContent =
            "Left palm detected. Show your right hand too.";

        previousPinch = false;

    } else if (rightHand) {

        statusText.textContent =
            "Right hand detected. Show your left palm.";

        previousPinch = false;

    } else {

        statusText.textContent =
            "No hands detected. Show both hands to the camera.";

        previousPinch = false;
    }

    animationFrameId = requestAnimationFrame(detectHands);
}


// ========================================
// 12. STOP GAME
// ========================================

function stopGame() {

    isRunning = false;

    if (animationFrameId) {
        cancelAnimationFrame(animationFrameId);
        animationFrameId = null;
    }

    if (cameraStream) {

        cameraStream.getTracks().forEach(track => {
            track.stop();
        });

        cameraStream = null;
    }

    video.srcObject = null;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    startButton.disabled = false;
    stopButton.disabled = true;

    previousPinch = false;

    statusText.textContent = "Game stopped.";
}


// ========================================
// 13. BUTTON EVENTS
// ========================================

startButton.addEventListener("click", startGame);

stopButton.addEventListener("click", stopGame);