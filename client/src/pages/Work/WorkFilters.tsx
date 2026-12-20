import React from 'react';
import { Download, Layers, List, Search, SquareKanban, User } from 'lucide-react';
import {
  ISSUE_STATUSES,
  ISSUE_STATUS_LABELS,
  type DomainInfo,
  type IssueStatus,
} from '@shared/api.interface';
import { Button } from '@client/src/components/ui/button';
import { Checkbox } from '@client/src/components/ui/checkbox';
import { Input } from '@client/src/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@client/src/components/ui/select';
import { ALL_OPTION, type WorkView } from './work-types';

interface WorkFiltersProps {
  domains: DomainInfo[];
  domainFilter: string;
  onDomainChange: (value: string) => void;
  statusFilter: string;
  onStatusChange: (value: string) => void;
  onlyMine: boolean;
  onOnlyMineChange: (value: boolean) => void;
  keyword: string;
  onKeywordChange: (value: string) => void;
  view: WorkView;
  onViewChange: (value: WorkView) => void;
  onExport: () => void;
  exportDisabled: boolean;
}

export const WorkFilters: React.FC<WorkFiltersProps> = ({
  domains,
  domainFilter,
  onDomainChange,
  statusFilter,
  onStatusChange,
  onlyMine,
  onOnlyMineChange,
  keyword,
  onKeywordChange,
  view,
  onViewChange,
  onExport,
  exportDisabled,
}) => {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select value={domainFilter} onValueChange={onDomainChange}>
        <SelectTrigger
          size="sm"
          aria-label="按域筛选"
          className="h-8 w-full text-[12px] sm:w-[150px]"
        >
          <SelectValue placeholder="全部域" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL_OPTION}>全部域</SelectItem>
          {domains.map((domain: DomainInfo) => (
            <SelectItem key={domain.key} value={domain.key}>
              {domain.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select value={statusFilter} onValueChange={onStatusChange}>
        <SelectTrigger
          size="sm"
          aria-label="按状态筛选"
          className="h-8 w-full text-[12px] sm:w-[130px]"
        >
          <SelectValue placeholder="全部状态" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL_OPTION}>全部状态</SelectItem>
          {ISSUE_STATUSES.map((status: IssueStatus) => (
            <SelectItem key={status} value={status}>
              {ISSUE_STATUS_LABELS[status]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <div className="flex items-center gap-1.5">
        <Checkbox
          id="work-only-mine"
          checked={onlyMine}
          onCheckedChange={(value) => onOnlyMineChange(value === true)}
          aria-label="只看我相关"
        />
        <label htmlFor="work-only-mine" className="cursor-pointer text-[12px] text-foreground">
          只看我相关
        </label>
      </div>

      <div className="relative w-full sm:w-auto">
        <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={keyword}
          onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
            onKeywordChange(event.target.value)
          }
          placeholder="搜索标题或编号"
          aria-label="搜索标题或编号"
          className="h-8 w-full pl-7 text-[12px] sm:w-[200px]"
        />
      </div>

      <div className="flex w-full flex-wrap items-center gap-1.5 sm:ml-auto sm:w-auto">
        <Button
          size="sm"
          variant={view === 'board' ? 'default' : 'outline'}
          aria-pressed={view === 'board'}
          className="h-8 gap-1 px-2.5 text-[12px]"
          onClick={() => onViewChange('board')}
        >
          <SquareKanban className="h-3.5 w-3.5" />
          看板
        </Button>
        <Button
          size="sm"
          variant={view === 'list' ? 'default' : 'outline'}
          aria-pressed={view === 'list'}
          className="h-8 gap-1 px-2.5 text-[12px]"
          onClick={() => onViewChange('list')}
        >
          <List className="h-3.5 w-3.5" />
          列表
        </Button>
        <Button
          size="sm"
          variant={view === 'mine' ? 'default' : 'outline'}
          aria-pressed={view === 'mine'}
          className="h-8 gap-1 px-2.5 text-[12px]"
          onClick={() => onViewChange('mine')}
        >
          <User className="h-3.5 w-3.5" />
          我的
        </Button>
        <Button
          size="sm"
          variant={view === 'chain' ? 'default' : 'outline'}
          aria-pressed={view === 'chain'}
          className="h-8 gap-1 px-2.5 text-[12px]"
          onClick={() => onViewChange('chain')}
        >
          <Layers className="h-3.5 w-3.5" />
          按链分组
        </Button>
        <Button
          size="sm"
          variant="outline"
          className="h-8 gap-1 px-2.5 text-[12px]"
          disabled={exportDisabled}
          onClick={onExport}
        >
          <Download className="h-3.5 w-3.5" />
          导出 CSV
        </Button>
      </div>
    </div>
  );
};
