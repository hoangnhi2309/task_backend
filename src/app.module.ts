import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { SupabaseModule } from './supabase/supabase.module';
import { AuthModule } from './auth/auth.module';
import { BoardsModule } from './boards/boards.module';

// sau này thêm: TeamsModule, LabelsModule, ActivityLogsModule, ...

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    SupabaseModule,
    BoardsModule,
    AuthModule,
  ],
})
export class AppModule {}
