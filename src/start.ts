if (process.env.APP_MODE === 'website') {
  await import('./start-website.js');
} else {
  await import('./index.js');
}
