import { createApp } from './app.js';

const port = Number(process.env.PORT || 3000);
createApp().listen(port, '0.0.0.0', () => {
  console.log(`项目更新中心已启动：http://0.0.0.0:${port}`);
});
