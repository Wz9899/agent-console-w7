import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Save, Trash2 } from 'lucide-react';
import type { SavedViewInfo } from '@shared/api.interface';
import {
  addSavedView,
  getErrorMessage,
  getSavedViews,
  removeSavedView,
} from '@client/src/api/console';
import { Button } from '@client/src/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@client/src/components/ui/dialog';
import { Input } from '@client/src/components/ui/input';
import { Skeleton } from '@client/src/components/ui/skeleton';
import { ALL_OPTION, type WorkView } from './work-types';

interface SavedViewsBarProps {
  view: WorkView;
  status: string;
  domainKey: string;
  onlyMine: boolean;
  onApply: (saved: SavedViewInfo) => void;
}

export const SavedViewsBar: React.FC<SavedViewsBarProps> = ({
  view,
  status,
  domainKey,
  onlyMine,
  onApply,
}) => {
  const queryClient = useQueryClient();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState('');

  const viewsQuery = useQuery({ queryKey: ['savedViews'], queryFn: getSavedViews });
  const views: SavedViewInfo[] = viewsQuery.data ?? [];

  const addMutation = useMutation({
    mutationFn: (payload: Omit<SavedViewInfo, 'id'>) => addSavedView(payload),
    retry: false,
    onSuccess: (next: SavedViewInfo[]) => {
      queryClient.setQueryData(['savedViews'], next);
      queryClient.invalidateQueries({ queryKey: ['savedViews'] });
      toast.success('已保存当前视图');
      setDialogOpen(false);
    },
    onError: (error: unknown) => toast.error(getErrorMessage(error, '保存视图失败')),
  });

  const removeMutation = useMutation({
    mutationFn: (id: string) => removeSavedView(id),
    retry: false,
    onSuccess: (next: SavedViewInfo[]) => {
      queryClient.setQueryData(['savedViews'], next);
      queryClient.invalidateQueries({ queryKey: ['savedViews'] });
      toast.success('已删除视图');
    },
    onError: (error: unknown) => toast.error(getErrorMessage(error, '删除视图失败')),
  });

  const handleOpen = (): void => {
    setName('');
    setNameError('');
    setDialogOpen(true);
  };

  const handleSave = (): void => {
    const trimmed = name.trim();
    if (!trimmed) {
      setNameError('请输入视图名称');
      return;
    }
    setNameError('');
    addMutation.mutate({
      name: trimmed,
      view,
      status: status === ALL_OPTION ? '' : status,
      domainKey: domainKey === ALL_OPTION ? '' : domainKey,
      assigneeType: onlyMine ? 'mine' : '',
    });
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-[11px] text-muted-foreground">已保存视图</span>

      {viewsQuery.isLoading ? <Skeleton className="h-7 w-24" /> : null}
      {viewsQuery.isError ? (
        <span className="text-[11px] text-status-danger">
          {getErrorMessage(viewsQuery.error, '已保存视图加载失败')}
        </span>
      ) : null}
      {!viewsQuery.isLoading && !viewsQuery.isError && views.length === 0 ? (
        <span className="text-[11px] text-muted-foreground">暂无</span>
      ) : null}

      {views.map((saved: SavedViewInfo) => (
        <span
          key={saved.id}
          className="inline-flex items-center overflow-hidden rounded-md border border-border bg-card"
        >
          <button
            type="button"
            onClick={() => onApply(saved)}
            className="px-2 py-1 text-[12px] text-foreground transition-colors duration-150 hover:bg-accent hover:text-primary"
          >
            {saved.name}
          </button>
          <button
            type="button"
            aria-label={`删除视图 ${saved.name}`}
            disabled={removeMutation.isPending}
            onClick={() => removeMutation.mutate(saved.id)}
            className="border-l border-border px-1.5 py-1 text-muted-foreground transition-colors duration-150 hover:bg-accent hover:text-status-danger disabled:opacity-50"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </span>
      ))}

      <Button
        size="sm"
        variant="outline"
        className="h-7 gap-1 px-2 text-[12px]"
        onClick={handleOpen}
      >
        <Save className="h-3 w-3" />
        保存当前视图
      </Button>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="font-display text-base">保存当前视图</DialogTitle>
            <DialogDescription>
              保存当前的视图模式与筛选条件，下次可从已保存视图一键应用。
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <label htmlFor="saved-view-name" className="text-[12px] font-medium text-foreground">
              视图名称
            </label>
            <Input
              id="saved-view-name"
              value={name}
              onChange={(event: React.ChangeEvent<HTMLInputElement>) => {
                setName(event.target.value);
                if (nameError) setNameError('');
              }}
              placeholder="例如：我的返工环节"
              maxLength={40}
              aria-invalid={nameError ? true : undefined}
              className="h-8 text-[13px]"
            />
            {nameError ? <p className="text-[12px] text-status-danger">{nameError}</p> : null}
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              disabled={addMutation.isPending}
              onClick={() => setDialogOpen(false)}
            >
              取消
            </Button>
            <Button size="sm" disabled={addMutation.isPending} onClick={handleSave}>
              {addMutation.isPending ? '保存中...' : '保存'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
