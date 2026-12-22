// Entry point for cPanel Node.js App
// This file starts both the Telegram Bot and the API Server

console.log('Starting Telegram Task Tracker...');

// One failed promise (a Telegram hiccup, a bad button) must not take the bot
// and the API down with it: log it and keep running.
process.on('unhandledRejection', (reason) => {
  const text = String(reason?.stack || reason?.message || reason).replace(/bot\d+:[\w-]+/g, 'bot<token>');
  console.error(`Unhandled rejection: ${text}`);
});

// Start the Telegram Bot
require('./bot/index.js');

// Start the API Server
require('./bot/api/server.js');

console.log('Bot and API server initialized successfully!');
