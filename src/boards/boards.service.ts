// src/boards/boards.service.ts
import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  ConflictException,   // 👈 Bắt buộc: Để báo lỗi đã tồn tại (409)
  BadRequestException, // 👈 Bắt buộc: Để báo lỗi input (400)
} from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';

type UserInfo = {
  email: string | null;
  full_name: string | null;
  avatar_url: string | null;
};

@Injectable()
export class BoardsService {
  constructor(private readonly supabase: SupabaseService) {}

  private db() {
    return this.supabase.getClient();
  }

  // Helper: lấy thông tin user từ Supabase auth (id -> email, full_name, avatar_url)
  private async buildUserInfoMap(userIds: string[]): Promise<Map<string, UserInfo>> {
    const uniqueIds = Array.from(new Set(userIds.filter((x) => !!x))) as string[];
    const result = new Map<string, UserInfo>();

    if (uniqueIds.length === 0) return result;

    try {
      const { data, error } = await this.supabase.getClient().auth.admin.listUsers();

      if (error) {
        console.error('buildUserInfoMap - listUsers error', error);
        return result;
      }

      const users = data?.users ?? [];
      for (const u of users as any[]) {
        if (!uniqueIds.includes(u.id)) continue;

        const meta = u.user_metadata ?? {};
        result.set(u.id, {
          email: u.email ?? null,
          full_name: meta.full_name ?? meta.name ?? null,
          avatar_url: meta.avatar_url ?? null,
        });
      }
    } catch (e) {
      console.error('buildUserInfoMap - exception', e);
    }

    return result;
  }

  // ================= BOARDS LIST =================

  async getBoardsForUser(userId: string) {
    const client = this.db();

    // 1️⃣ Boards do user tạo
    const { data: ownedBoards, error: ownedErr } = await client
      .from('boards')
      .select('id, name, description, color, background, owner_id, created_at')
      .eq('owner_id', userId)
      .order('created_at', { ascending: true });

    if (ownedErr) throw ownedErr;

    const owned = ownedBoards ?? [];
    const hasMembersMap = new Map<string, boolean>();

    if (owned.length > 0) {
      const ownedIds = owned.map((b: any) => b.id);
      const { data: memberRowsForOwned, error: membersErr } = await client
        .from('board_members')
        .select('board_id')
        .in('board_id', ownedIds);

      if (membersErr) throw membersErr;

      for (const row of (memberRowsForOwned ?? []) as any[]) {
        if (row.board_id) hasMembersMap.set(row.board_id, true);
      }
    }

    const ownedWithFlag = owned.map((b: any) => ({
      ...b,
      has_members: hasMembersMap.get(b.id) ?? false,
    }));

    // 2️⃣ Boards user được share (board_members)
    const { data: memberRows, error: memberErr } = await client
      .from('board_members')
      .select('board_id')
      .eq('user_id', userId);

    if (memberErr) throw memberErr;

    const memberBoardIds = (memberRows ?? [])
      .map((r: any) => r.board_id)
      .filter((id: string) => !ownedWithFlag.some((b: any) => b.id === id));

    let shared: any[] = [];
    if (memberBoardIds.length > 0) {
      const { data: sharedBoards, error: sharedErr } = await client
        .from('boards')
        .select('id, name, description, color, background, owner_id, created_at')
        .in('id', memberBoardIds);

      if (sharedErr) throw sharedErr;
      shared = sharedBoards ?? [];
    }

    return [...ownedWithFlag, ...shared];
  }

  // ================= CREATE / DELETE BOARD =================

  async createBoard(
    ownerId: string,
    body: { name: string; description?: string; color?: string; background?: string },
  ) {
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

    if (error) throw error;

    const boardId = board.id;

    // Tạo 3 cột mặc định
    await this.db()
      .from('columns')
      .insert([
        { board_id: boardId, title: 'To Do', position: 0 },
        { board_id: boardId, title: 'Doing', position: 1 },
        { board_id: boardId, title: 'Done', position: 2 },
      ]);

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

  // ================= INVITE / INVITATIONS (ĐÃ SỬA LOGIC) =================

  // ... bên trong hàm inviteMember ...

  async inviteMember(
    boardId: string,
    inviterId: string,
    body: { email?: string; userId?: string },
  ) {
    const client = this.db();

    // 1. Kiểm tra board + quyền của inviter
    const { data: board, error: boardErr } = await client
      .from('boards')
      .select('id, owner_id')
      .eq('id', boardId)
      .single();

    if (boardErr || !board) {
      throw new NotFoundException('Không tìm thấy bảng này'); // Board not found
    }

    // 👇 SỬA DÒNG NÀY (Chỉ owner mới được mời)
    if (board.owner_id !== inviterId) {
      throw new ForbiddenException('Chỉ chủ sở hữu bảng mới có quyền mời thành viên');
    }

    // 2. Xác định user được mời
    let targetUserId = body.userId;

    if (!targetUserId && body.email) {
      const { data: allUsers, error: listErr } = await this.supabase
        .getClient()
        .auth.admin.listUsers();

      if (listErr) {
        console.error('List users error', listErr);
        throw new BadRequestException('Lỗi lấy danh sách người dùng');
      }

      const emailToFind = body.email.trim().toLowerCase();
      const targetUser = allUsers?.users?.find(
        (u: any) => u.email?.toLowerCase() === emailToFind,
      );

      // 👇 Việt hóa: Không tìm thấy email
      if (!targetUser) {
        throw new NotFoundException('Không tìm thấy người dùng với email này');
      }

      targetUserId = targetUser.id;
    }

    if (!targetUserId) {
      throw new BadRequestException('Thiếu thông tin email hoặc userId');
    }

    // 👇 Việt hóa: Mời chính mình
    if (targetUserId === inviterId) {
      throw new BadRequestException('Bạn không thể mời chính mình');
    }

    // 3. Nếu đã là member thì không mời nữa
    const { data: existingMember, error: memberErr } = await client
      .from('board_members')
      .select('id')
      .eq('board_id', boardId)
      .eq('user_id', targetUserId)
      .maybeSingle();

    if (memberErr) throw memberErr;

    // 👇 Việt hóa: Đã là thành viên
    if (existingMember) {
      throw new ConflictException('Người này đã là thành viên của bảng rồi');
    }

    // 4. Kiểm tra lời mời pending
    const { data: existingInvite, error: inviteCheckErr } = await client
      .from('invitations')
      .select('id, status')
      .eq('board_id', boardId)
      .eq('user_id', targetUserId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (inviteCheckErr) throw inviteCheckErr;

    // 👇 Việt hóa: Đã mời rồi (đang chờ)
    if (existingInvite && existingInvite.status === 'pending') {
      throw new ConflictException('Đã gửi lời mời cho người này rồi (đang chờ chấp nhận)');
    }

    // 5. Tạo invitation mới
    // ... code tạo invitation giữ nguyên ...
    const { data: invitation, error: insertInviteErr } = await client
      .from('invitations')
      .insert({
        board_id: boardId,
        user_id: targetUserId,
        invited_by: inviterId,
        status: 'pending',
      })
      .select('id, board_id, user_id, status, created_at')
      .single();

    if (insertInviteErr) {
      throw insertInviteErr;
    }

    return {
      success: true,
      message: 'Đã gửi lời mời thành công', // Sửa luôn thông báo thành công
      invitation,
    };
  }

  async getInvitationsForUser(userId: string) {
    const client = this.db();

    const { data, error } = await client
      .from('invitations')
      .select(`id, board_id, invited_by, status, created_at, boards ( name )`)
      .eq('user_id', userId)
      .eq('status', 'pending')
      .order('created_at', { ascending: false });

    if (error) throw error;

    const invitations = data ?? [];
    if (invitations.length === 0) return [];

    // Map email người mời
    let emailMap = new Map<string, string>();
    try {
      const { data: usersData } = await this.supabase.getClient().auth.admin.listUsers();
      const users = usersData?.users ?? [];

      // 🔥 FIX LỖI TẠI ĐÂY:
      emailMap = new Map(
        users.map((u: any) => [String(u.id), String(u.email)] as [string, string])
      );

    } catch (e) {
      console.error('getInvitationsForUser map email error', e);
    }

    return invitations.map((inv: any) => ({
      ...inv,
      board_name: inv?.boards?.name ?? null,
      invited_by_email: emailMap.get(inv.invited_by) ?? null,
    }));
  }

  async acceptInvitation(invitationId: string, userId: string) {
    const client = this.db();

    const { data: invite, error: inviteErr } = await client
      .from('invitations')
      .select('id, board_id, user_id, status')
      .eq('id', invitationId)
      .single();

    if (inviteErr || !invite) throw new NotFoundException('Invitation not found');
    if (invite.user_id !== userId) throw new ForbiddenException('This invitation is not for you');

    if (invite.status !== 'pending') {
      return { message: 'Invitation already processed', status: invite.status };
    }

    // Thêm member
    const { data: existingMember } = await client
      .from('board_members')
      .select('id')
      .eq('board_id', invite.board_id)
      .eq('user_id', userId)
      .maybeSingle();

    if (!existingMember) {
      await client.from('board_members').insert({
        board_id: invite.board_id,
        user_id: userId,
        role: 'MEMBER',
      });
    }

    const { data: updated } = await client
      .from('invitations')
      .update({ status: 'accepted' })
      .eq('id', invitationId)
      .select()
      .single();

    return { message: 'Invitation accepted', invitation: updated };
  }

  async rejectInvitation(invitationId: string, userId: string) {
    const client = this.db();

    const { data: invite, error: inviteErr } = await client
      .from('invitations')
      .select('id, user_id, status')
      .eq('id', invitationId)
      .single();

    if (inviteErr || !invite) throw new NotFoundException('Invitation not found');
    if (invite.user_id !== userId) throw new ForbiddenException('This invitation is not for you');

    if (invite.status !== 'pending') {
      return { message: 'Invitation already processed', status: invite.status };
    }

    const { data: updated } = await client
      .from('invitations')
      .update({ status: 'rejected' })
      .eq('id', invitationId)
      .select()
      .single();

    return { message: 'Invitation rejected', invitation: updated };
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
      .select()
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

  // ================= CARDS (TASKS) =================

  async getCards(boardId: string) {
    const { data, error } = await this.db()
      .from('tasks')
      .select('id, column_id, title, status, description, position, assignee')
      .eq('project_id', boardId)
      .order('position', { ascending: true });

    if (error) throw error;
    return (data ?? []).map((t: any) => ({ ...t, columnId: t.column_id }));
  }

  async createCard(boardId: string, columnId: string, title: string, position: number) {
    const { data, error } = await this.db()
      .from('tasks')
      .insert({
        project_id: boardId,
        column_id: columnId,
        title,
        status: 'To Do',
        position,
      })
      .select()
      .single();

    if (error) throw error;
    return { ...data, columnId: data.column_id };
  }

  async updateCard(id: string, patch: any) {
    const { data, error } = await this.db()
      .from('tasks')
      .update(patch)
      .eq('id', id)
      .select()
      .single();

    if (error) throw error;
    return { ...data, columnId: data.column_id };
  }

  async deleteCard(cardId: string) {
    const { error } = await this.db()
      .from('tasks')
      .delete()
      .eq('id', cardId);

    if (error) throw error;
    return { success: true };
  }

  // ================= BOARD DETAIL + MEMBERS =================

  async getBoardById(id: string, userId: string) {
    const client = this.db();

    // 1️⃣ Lấy board
    const { data: board, error } = await client
      .from('boards')
      .select('id, name, description, color, background, owner_id, created_at')
      .eq('id', id)
      .single();

    if (error && error.code !== 'PGRST116') throw error;
    if (!board) throw new NotFoundException('Board not found');

    // 2️⃣ Quyền truy cập: owner hoặc member
    if (board.owner_id !== userId) {
      const { data: memberRow } = await client
        .from('board_members')
        .select('id')
        .eq('board_id', id)
        .eq('user_id', userId)
        .maybeSingle();

      if (!memberRow) {
        throw new ForbiddenException('You are not a member of this board');
      }
    }

    // 3️⃣ Lấy member rows
    const { data: memberRows } = await client
      .from('board_members')
      .select('user_id, role')
      .eq('board_id', id);

    const memberIds: string[] = [];

    if (board.owner_id) memberIds.push(board.owner_id);
    for (const m of (memberRows ?? []) as any[]) {
      if (m.user_id) memberIds.push(m.user_id);
    }

    const userInfoMap = await this.buildUserInfoMap(memberIds);

    // 4️⃣ Build mảng members
    const members: any[] = [];

    if (board.owner_id) {
      const u = userInfoMap.get(board.owner_id);
      members.push({
        user_id: board.owner_id,
        role: 'OWNER',
        email: u?.email,
        full_name: u?.full_name,
        avatar_url: u?.avatar_url,
      });
    }

    for (const m of (memberRows ?? []) as any[]) {
      if (!m.user_id || m.user_id === board.owner_id) continue;

      const u = userInfoMap.get(m.user_id);
      members.push({
        user_id: m.user_id,
        role: m.role ?? 'MEMBER',
        email: u?.email,
        full_name: u?.full_name,
        avatar_url: u?.avatar_url,
      });
    }

    return { ...board, members };
  }

  async getBoardMembers(boardId: string) {
    const client = this.db();
    const { data: memberRows, error } = await client
      .from('board_members')
      .select('user_id, role')
      .eq('board_id', boardId);

    if (error) throw error;

    const ids = (memberRows ?? [])
      .map((m: any) => m.user_id)
      .filter((x: any) => !!x);

    const infoMap = await this.buildUserInfoMap(ids);

    return (memberRows ?? []).map((m: any) => {
      const u = infoMap.get(m.user_id);
      return {
        user_id: m.user_id,
        role: m.role ?? 'MEMBER',
        email: u?.email,
        full_name: u?.full_name,
        avatar_url: u?.avatar_url,
      };
    });
  }
}