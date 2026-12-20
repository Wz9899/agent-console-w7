import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@client/src/components/ui/button';

export interface PaginationBarProps {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  itemLabel?: string;
}

export const PaginationBar: React.FC<PaginationBarProps> = ({
  page,
  pageSize,
  total,
  onPageChange,
  itemLabel = '条',
}) => {
  const totalPages: number = Math.max(1, Math.ceil(total / pageSize));
  const currentPage: number = Math.min(Math.max(page, 1), totalPages);
  const start: number = total === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const end: number = Math.min(currentPage * pageSize, total);

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-card px-2.5 py-2 text-[12px] text-muted-foreground">
      <span className="tnum">
        {total === 0 ? `共 0 ${itemLabel}` : `第 ${start}-${end} ${itemLabel} / 共 ${total} ${itemLabel}`}
      </span>
      <div className="flex items-center gap-1.5">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-7 px-2 text-[12px]"
          disabled={currentPage <= 1}
          onClick={() => onPageChange(currentPage - 1)}
          aria-label="上一页"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          上一页
        </Button>
        <span className="tnum px-1 text-[12px] text-foreground">
          {currentPage}/{totalPages}
        </span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-7 px-2 text-[12px]"
          disabled={currentPage >= totalPages}
          onClick={() => onPageChange(currentPage + 1)}
          aria-label="下一页"
        >
          下一页
          <ChevronRight className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
};
