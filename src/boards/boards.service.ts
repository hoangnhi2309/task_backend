// src/boards/boards.service.ts
import { Injectable } from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';

@Injectable()
export class BoardsService {
  constructor(private supabase: SupabaseService) {}

  private db() {
    return this.supabase.getClient();
  }

  // ================= BOARDS =================

  async getBoardsForUser(userId: string) {
    const { data, error } = await this.db()
      .from('boards')
      .select('*')
      .eq('owner_id', userId)
      .order('created_at', { ascending: true });

    if (error) throw error;
    return data;
  }

  async createBoard(
    ownerId: string,
    body: { name: string; description?: string; color?: string; background?: string },
  ) {
    // 1. Tạo board
    const { data: board, error } = await this.db()
      .from('boards')
      .insert({
        owner_id: ownerId,
        name: body.name,
        description: body.description ?? '',
        color: body.color,
        background: body.background,
      })
      .select('id, name, description, color, background, owner_id, created_at')
      .single();

    if (error) {
      console.error('createBoard error', error);
      throw error;
    }

    const boardId = board.id;

    // 2. Tạo 3 cột mặc định
    const { error: colError } = await this.db()
      .from('columns')
      .insert([
        { board_id: boardId, title: 'To Do',  position: 0 },
        { board_id: boardId, title: 'Doing', position: 1 },
        { board_id: boardId, title: 'Done',  position: 2 },
      ]);

    if (colError) {
      console.error('create default columns error', colError);
      // nếu muốn chặt chẽ hơn có thể: throw colError;
    }

    // 3. Trả board cho FE
    return board;
  }

  async deleteBoard(boardId: string, ownerId: string) {
    const { error } = await this.db()
      .from('boards')
      .delete()
      .eq('id', boardId)
      .eq('owner_id', ownerId);

    if (error) throw error;
    return { success: true };
  }

  // ================= COLUMNS =================

  async getColumns(boardId: string) {
    const { data, error } = await this.db()
      .from('columns')
      .select('id, title, position')
      .eq('board_id', boardId)
      .order('position', { ascending: true });

    if (error) throw error;
    return data;
  }

  async createColumn(boardId: string, title: string, position: number) {
    const { data, error } = await this.db()
      .from('columns')
      .insert({ board_id: boardId, title, position })
      .select('id, title, position')
      .single();

    if (error) throw error;
    return data;
  }

  async deleteColumn(columnId: string) {
    const { error } = await this.db()
      .from('columns')
      .delete()
      .eq('id', columnId);

    if (error) throw error;
    return { success: true };
  }

  // ================= CARDS (tasks) =================

  async getCards(boardId: string) {
    const { data, error } = await this.db()
      .from('tasks')
      .select(
        'id, column_id, title, status, description, position, assignee',
      )
      .eq('project_id', boardId)
      .order('position', { ascending: true });

    if (error) {
      console.error('getCards error', error);
      throw error;
    }

    // thêm field columnId cho FE (vẫn giữ column_id để tương thích)
    return (data ?? []).map((t: any) => ({
      ...t,
      columnId: t.column_id,
    }));
  }

  async createCard(
    boardId: string,
    columnId: string,
    title: string,
    position: number,
  ) {
    const { data, error } = await this.db()
      .from('tasks')
      .insert({
        project_id: boardId,
        column_id: columnId,
        title,                // dùng cột title đúng với schema
        status: 'To Do',
        position,
      })
      .select(
        'id, column_id, title, status, description, position, assignee',
      )
      .single();

    if (error) {
      console.error('createCard error', error);
      throw error;
    }

    return {
      ...data,
      columnId: data.column_id,
    };
  }

  async updateCard(id: string, patch: any) {
    // patch có thể chứa title, status, assignee, description
    const { data, error } = await this.db()
      .from('tasks')
      .update(patch)
      .eq('id', id)
      .select(
        'id, column_id, title, status, description, position, assignee',
      )
      .single();

    if (error) {
      console.error('updateCard error', error);
      throw error;
    }

    return {
      ...data,
      columnId: data.column_id,
    };
  }

  async deleteCard(cardId: string) {
    const { error } = await this.db()
      .from('tasks')
      .delete()
      .eq('id', cardId);

    if (error) throw error;

    return { success: true };
  }

  async getBoardById(id: string, ownerId: string) {
    const { data, error } = await this.db()
      .from('boards')
      .select('id, name, description, color, background, owner_id, created_at')
      .eq('id', id)
      .eq('owner_id', ownerId)   // đảm bảo đúng chủ board
      .single();

    if (error) {
      console.error('getBoardById error', error);
      throw error;
    }

    return data;
  }

}
