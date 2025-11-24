// src/main.ts
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Kích hoạt CORS (Cross-Origin Resource Sharing)
  // để cho phép ứng dụng frontend (Angular) trên port 4200 truy cập API.
  app.enableCors({
    origin: 'http://localhost:4200',
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
    allowedHeaders: 'Content-Type, Authorization',
    credentials: true,
  });

  // Khởi động API trên cổng 3000
  const PORT = 3000;
  await app.listen(PORT);
  console.log(`API listening on http://localhost:${PORT}`);
}

bootstrap();