const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

// Роздаємо статичні файли з папки public
app.use(express.static('public'));

// Сховище стану всіх ігор
const games = {};

io.on('connection', (socket) => {
    console.log('Користувач підключився:', socket.id);

    // 1. Створення гри
    socket.on('createGame', (playerName) => {
        const roomId = Math.random().toString(36).substring(2, 8).toUpperCase();
        games[roomId] = {
            id: roomId,
            host: socket.id,
            players: [{ id: socket.id, name: playerName, active: true }],
            status: 'waiting', // waiting, playing, finished
            usedWords: [],
            lastLetter: '',
            turnIndex: 0
        };
        socket.join(roomId);
        socket.emit('gameCreated', roomId);
        io.to(roomId).emit('updateState', games[roomId]);
    });

    // 2. Підключення до існуючої гри
    socket.on('joinGame', ({ roomId, playerName }) => {
        const game = games[roomId];
        if (!game) return socket.emit('errorMsg', 'Гру не знайдено');
        if (game.status !== 'waiting') return socket.emit('errorMsg', 'Гра вже триває або завершена');

        game.players.push({ id: socket.id, name: playerName, active: true });
        socket.join(roomId);
        io.to(roomId).emit('updateState', game);
    });

    // 3. Старт гри (тільки хост, мінімум 2 гравці)
    socket.on('startGame', (roomId) => {
        const game = games[roomId];
        if (game && game.host === socket.id && game.players.length >= 2) {
            game.status = 'playing';
            io.to(roomId).emit('updateState', game);
        }
    });

    // 4. Логіка ходу (відправка слова)
    socket.on('playWord', ({ roomId, word }) => {
        const game = games[roomId];
        if (!game || game.status !== 'playing') return;

        const currentPlayer = game.players[game.turnIndex];
        if (currentPlayer.id !== socket.id) return socket.emit('errorMsg', 'Зараз не ваш хід!');

        const normalizedWord = word.trim().toLowerCase();
        
        // Перевірки валідності слова
        if (normalizedWord.length < 2) return socket.emit('errorMsg', 'Слово занадто коротке');
        if (game.usedWords.includes(normalizedWord)) return socket.emit('errorMsg', 'Це слово вже було!');
        if (game.lastLetter && !normalizedWord.startsWith(game.lastLetter)) {
            return socket.emit('errorMsg', `Слово має починатися на літеру '${game.lastLetter.toUpperCase()}'`);
        }

        // Слово прийнято
        game.usedWords.push(normalizedWord);

        // Визначаємо останню літеру (ігноруємо м'який знак, ъ, ы, й)
        let lastChar = normalizedWord.slice(-1);
        if (['ь', 'ъ', 'ы', 'й'].includes(lastChar)) {
            lastChar = normalizedWord.slice(-2, -1);
        }
        game.lastLetter = lastChar;

        nextTurn(game, roomId);
    });

    // 5. Відмова від ходу (вибування)
    socket.on('skipTurn', (roomId) => {
        const game = games[roomId];
        if (!game || game.status !== 'playing') return;

        const currentPlayer = game.players[game.turnIndex];
        if (currentPlayer.id !== socket.id) return;

        currentPlayer.active = false;
        io.to(roomId).emit('systemMsg', `${currentPlayer.name} здався та вибуває!`);
        
        checkWinCondition(game, roomId);
    });

    // 6. Відключення від сервера
    socket.on('disconnect', () => {
        for (const roomId in games) {
            const game = games[roomId];
            const player = game.players.find(p => p.id === socket.id);
            if (player) {
                player.active = false;
                io.to(roomId).emit('systemMsg', `${player.name} відключився.`);
                checkWinCondition(game, roomId);
            }
        }
    });

    // 7. Вихід в меню
    socket.on('leaveGame', (roomId) => {
        const game = games[roomId];
        if (!game) return;
        // Шукаємо гравця
        const player = game.players.find(p => p.id === socket.id);
        if (player) {
            player.active = false;
            socket.leave(roomId); // Видаляємо з кімнати Socket.IO
            io.to(roomId).emit('systemMsg', `${player.name} покинув гру та вийшов у меню.`);
            
            // Перевіряємо, чи потрібно завершити гру або передати хід
            checkWinCondition(game, roomId);
        }
    });
});


// Допоміжна функція передачі ходу
function nextTurn(game, roomId) {
    let attempts = 0;
    do {
        game.turnIndex = (game.turnIndex + 1) % game.players.length;
        attempts++;
    } while (!game.players[game.turnIndex].active && attempts < game.players.length);

    io.to(roomId).emit('updateState', game);
}

// Допоміжна функція перевірки переможця
function checkWinCondition(game, roomId) {
    const activePlayers = game.players.filter(p => p.active);
    if (activePlayers.length === 1 && game.status === 'playing') {
        game.status = 'finished';
        io.to(roomId).emit('gameOver', activePlayers[0]);
    } else if (activePlayers.length === 0) {
        game.status = 'finished';
    } else {
        nextTurn(game, roomId);
    }
}

server.listen(3000, () => {
    console.log('Сервер запущено на http://localhost:3000');
});