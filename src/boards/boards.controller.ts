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
@Controller('boards') // => tất cả route đều bắt đầu bằng /boards
export class BoardsController {
  constructor(private readonly boards: BoardsService) {}

  // Helper lấy userId từ request (được guard gắn vào)
  private getUserIdFromReq(req: any): string {
    const u = req.user || {};
    return u.id || u.sub || u.user_id || u.userId;
  }

  // ================= BOARDS LIST / DETAIL =================

  // GET /boards  – danh sách board của user hiện tại
  @Get()
  getMyBoards(@Req() req: any) {
    const userId = this.getUserIdFromReq(req);
    return this.boards.getBoardsForUser(userId);
  }

  // GET /boards/:id – chi tiết 1 board (kèm members)
  @Get(':id')
  getBoard(@Req() req: any, @Param('id') id: string) {
    const userId = this.getUserIdFromReq(req);
    return this.boards.getBoardById(id, userId);
  }

  // GET /boards/:id/members – chỉ trả riêng danh sách member
  @Get(':id/members')
  getBoardMembers(@Param('id') id: string) {
    return this.boards.getBoardMembers(id);
  }

  // POST /boards – tạo board + 3 cột mặc định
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

  // DELETE /boards/:id – xoá board (chỉ owner)
  @Delete(':id')
  deleteBoard(@Req() req: any, @Param('id') id: string) {
    const userId = this.getUserIdFromReq(req);
    return this.boards.deleteBoard(id, userId);
  }

  // ================= INVITE / INVITATIONS =================

  // POST /boards/:id/invite – mời member vào board
  @Post(':id/invite')
  inviteMember(
    @Req() req: any,
    @Param('id') id: string,
    @Body() body: { email?: string; userId?: string },
  ) {
    const userId = this.getUserIdFromReq(req); // người mời
    return this.boards.inviteMember(id, userId, body);
  }

  // GET /boards/invitations/me – lấy lời mời của user hiện tại
  @Get('invitations/me')
  getMyInvitations(@Req() req: any) {
    const userId = this.getUserIdFromReq(req);
    return this.boards.getInvitationsForUser(userId);
  }

  // POST /boards/invitations/:id/accept – chấp nhận lời mời
  @Post('invitations/:id/accept')
  acceptInvitation(@Req() req: any, @Param('id') id: string) {
    const userId = this.getUserIdFromReq(req);
    return this.boards.acceptInvitation(id, userId);
  }

  // POST /boards/invitations/:id/reject – từ chối lời mời
  @Post('invitations/:id/reject')
  rejectInvitation(@Req() req: any, @Param('id') id: string) {
    const userId = this.getUserIdFromReq(req);
    return this.boards.rejectInvitation(id, userId);
  }

  // ================= COLUMNS =================

  // GET /boards/:id/columns – lấy danh sách cột
  @Get(':id/columns')
  getColumns(@Param('id') id: string) {
    return this.boards.getColumns(id);
  }

  // POST /boards/columns – tạo cột mới
  @Post('columns')
  createColumn(
    @Body() body: { boardId: string; title: string; position?: number },
  ) {
    const pos = body.position ?? 0;
    return this.boards.createColumn(body.boardId, body.title, pos);
  }

  // DELETE /boards/columns/:id – xoá cột
  @Delete('columns/:id')
  deleteColumn(@Param('id') id: string) {
    return this.boards.deleteColumn(id);
  }

  // ================= CARDS (TASKS) =================

  // GET /boards/:id/cards – lấy tất cả task trong board
  @Get(':id/cards')
  getCards(@Param('id') id: string) {
    return this.boards.getCards(id);
  }

  // POST /boards/cards – tạo task mới
  @Post('cards')
  createCard(
    @Body()
    body: { boardId: string; columnId: string; title: string; position?: number },
  ) {
    const pos = body.position ?? 0;
    return this.boards.createCard(body.boardId, body.columnId, body.title, pos);
  }

  // PATCH /boards/cards/:id – cập nhật task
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

  // DELETE /boards/cards/:id – xoá task
  @Delete('cards/:id')
  deleteCard(@Param('id') id: string) {
    return this.boards.deleteCard(id);
  }
}
