// src/boards/boards.controller.ts
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { BoardsService } from './boards.service';
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard';

@UseGuards(SupabaseAuthGuard)
@Controller('boards')   // => TẤT CẢ route ở dưới đều bắt đầu bằng /boards
export class BoardsController {
  constructor(private readonly boards: BoardsService) {}

  // helper lấy userId từ req
  private getUserIdFromReq(req: any): string {
    const u = req.user || {};
    return u.id || u.sub || u.user_id || u.userId;
  }

  // GET /boards  (danh sách board của user)
  @Get()
  getMyBoards(@Req() req: any) {
    const userId = this.getUserIdFromReq(req);
    return this.boards.getBoardsForUser(userId);
  }

  // ✅ GET /boards/:id  (lấy thông tin 1 board – dùng cho background)
  @Get(':id')
  getBoard(@Req() req: any, @Param('id') id: string) {
    const userId = this.getUserIdFromReq(req);
    return this.boards.getBoardById(id, userId);
  }

  // POST /boards  (tạo board + 3 cột mặc định)
  @Post()
  createBoard(
    @Req() req: any,
    @Body()
    body: {
      name: string;
      description?: string;
      color?: string;
      background?: string;
    },
  ) {
    const userId = this.getUserIdFromReq(req);
    return this.boards.createBoard(userId, body);
  }

  // DELETE /boards/:id
  @Delete(':id')
  deleteBoard(@Req() req: any, @Param('id') id: string) {
    const userId = this.getUserIdFromReq(req);
    return this.boards.deleteBoard(id, userId);
  }

  // GET /boards/:id/columns
  @Get(':id/columns')
  getColumns(@Param('id') id: string) {
    return this.boards.getColumns(id);
  }

  // GET /boards/:id/cards
  @Get(':id/cards')
  getCards(@Param('id') id: string) {
    return this.boards.getCards(id);
  }

  // POST /boards/columns
  @Post('columns')
  createColumn(
    @Body() body: { boardId: string; title: string; position?: number },
  ) {
    const pos = body.position ?? 0;
    return this.boards.createColumn(body.boardId, body.title, pos);
  }

  // DELETE /boards/columns/:id
  @Delete('columns/:id')
  deleteColumn(@Param('id') id: string) {
    return this.boards.deleteColumn(id);
  }

  // POST /boards/cards
  @Post('cards')
  createCard(
    @Body()
    body: { boardId: string; columnId: string; title: string; position?: number },
  ) {
    const pos = body.position ?? 0;
    return this.boards.createCard(body.boardId, body.columnId, body.title, pos);
  }

  // PATCH /boards/cards/:id
  @Patch('cards/:id')
  updateCard(
    @Param('id') id: string,
    @Body()
    body: {
      title?: string;
      status?: string;
      assignee?: string;
      description?: string;
    },
  ) {
    return this.boards.updateCard(id, body);
  }

  // DELETE /boards/cards/:id
  @Delete('cards/:id')
  deleteCard(@Param('id') id: string) {
    return this.boards.deleteCard(id);
  }
}
