const socket = io();

// Елементи DOM
const loginScreen = document.getElementById('login-screen');
const lobbyScreen = document.getElementById('lobby-screen');
const gameScreen = document.getElementById('game-screen');

const playerNameInput = document.getElementById('playerName');
const joinRoomIdInput = document.getElementById('joinRoomId');
const displayRoomId = document.getElementById('displayRoomId');
const playersList = document.getElementById('playersList');
const btnStart = document.getElementById('btnStart');

const turnIndicator = document.getElementById('turnIndicator');
const lastLetterDisplay = document.getElementById('lastLetterDisplay');
const wordInput = document.getElementById('wordInput');
const wordHistory = document.getElementById('wordHistory');
const errorMessage = document.getElementById('errorMessage');

let currentRoomId = null;
let myId = null;

socket.on('connect', () => { myId = socket.id; });

// --- Відправка подій на сервер ---

document.getElementById('btnCreate').addEventListener('click', () => {
    const name = playerNameInput.value.trim();
    if (name) socket.emit('createGame', name);
});

document.getElementById('btnJoin').addEventListener('click', () => {
    const name = playerNameInput.value.trim();
    const room = joinRoomIdInput.value.trim().toUpperCase();
    if (name && room) socket.emit('joinGame', { roomId: room, playerName: name });
});

btnStart.addEventListener('click', () => {
    socket.emit('startGame', currentRoomId);
});

document.getElementById('btnSubmitWord').addEventListener('click', sendWord);
wordInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') sendWord();
});

function sendWord() {
    const word = wordInput.value.trim();
    if (word) {
        socket.emit('playWord', { roomId: currentRoomId, word });
        wordInput.value = '';
        errorMessage.innerText = '';
    }
}

document.getElementById('btnSkipTurn').addEventListener('click', () => {
    socket.emit('skipTurn', currentRoomId);
});

// --- Обробка подій від сервера ---

socket.on('gameCreated', (roomId) => {
    currentRoomId = roomId;
});

socket.on('updateState', (game) => {
    currentRoomId = game.id;
    
    // Перемикання екранів
    loginScreen.classList.add('hidden');
    if (game.status === 'waiting') {
        lobbyScreen.classList.remove('hidden');
        gameScreen.classList.add('hidden');
        
        displayRoomId.innerText = game.id;
        playersList.innerHTML = '';
        game.players.forEach(p => {
            const li = document.createElement('li');
            li.innerText = p.name + (p.id === game.host ? ' (Хост)' : '');
            playersList.appendChild(li);
        });

        // Показуємо кнопку старту тільки хосту і якщо є >= 2 гравці
        if (myId === game.host && game.players.length >= 2) {
            btnStart.classList.remove('hidden');
        } else {
            btnStart.classList.add('hidden');
        }
    } else if (game.status === 'playing') {
        lobbyScreen.classList.add('hidden');
        gameScreen.classList.remove('hidden');

        // Оновлення інтерфейсу гри
        const currentPlayer = game.players[game.turnIndex];
        
        if (currentPlayer.id === myId) {
            turnIndicator.innerText = "Ваш хід!";
            turnIndicator.style.color = "#4CAF50";
            wordInput.disabled = false;
        } else {
            turnIndicator.innerText = `Хід гравця: ${currentPlayer.name}`;
            turnIndicator.style.color = "#ffffff";
            wordInput.disabled = true;
        }

        lastLetterDisplay.innerText = game.lastLetter ? game.lastLetter.toUpperCase() : "Будь-яка";
        
        // Оновлюємо історію слів
        wordHistory.innerHTML = '';
        game.usedWords.forEach(w => {
            const div = document.createElement('div');
            div.innerText = w;
            wordHistory.appendChild(div);
        });
        wordHistory.scrollTop = wordHistory.scrollHeight;
    }
});

socket.on('errorMsg', (msg) => {
    errorMessage.innerText = msg;
    setTimeout(() => errorMessage.innerText = '', 3000);
});

socket.on('systemMsg', (msg) => {
    const div = document.createElement('div');
    div.className = 'system-msg';
    div.innerText = msg;
    wordHistory.appendChild(div);
    wordHistory.scrollTop = wordHistory.scrollHeight;
});

socket.on('gameOver', (winner) => {
    turnIndicator.innerText = `ГРА ЗАВЕРШЕНА! Переможець: ${winner.name} 🏆`;
    turnIndicator.style.color = "#FFD700";
    wordInput.disabled = true;
    document.getElementById('btnSubmitWord').disabled = true;
    document.getElementById('btnSkipTurn').disabled = true;
});

// --- Логіка виходу в меню ---
const leaveButtons = document.querySelectorAll('.btnLeave');

leaveButtons.forEach(btn => {
    btn.addEventListener('click', () => {
        if (currentRoomId) {
            socket.emit('leaveGame', currentRoomId);
        }
        
        // Скидаємо поточну кімнату
        currentRoomId = null;
        
        // Повертаємо інтерфейс до початкового стану
        gameScreen.classList.add('hidden');
        lobbyScreen.classList.add('hidden');
        loginScreen.classList.remove('hidden');
        
        // Очищаємо поля
        wordInput.value = '';
        errorMessage.innerText = '';
        wordHistory.innerHTML = '';
    });
});