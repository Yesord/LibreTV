'use client';

import { cn } from '@/lib/utils';

interface SteelCanisterClaspProps {
  /** 是否处于已拉开状态 */
  isOpen?: boolean;
  /** 是否正在被鼠标拖拽 */
  isDragging?: boolean;
  /** 紧凑尺寸（用于 ZZZ 舞台左侧主铁盒） */
  compact?: boolean;
  ariaLabel?: string;
  onKeyDown?: (e: React.KeyboardEvent<HTMLDivElement>) => void;
  className?: string;
}

/**
 * 老式写实锈迹锻铁皮盒金属搭扣（完全去塑料感）：
 * - 铆钉冲压深灰铁皮底座 + 氧化铁锈斑驳质感 + 弯曲暗铁丝弹簧拉环；
 * - 无塑料发光胶囊、无高饱和霓虹边框，精准吻合老式 35mm 铁皮胶卷盒与厚涂工业风。
 */
export function SteelCanisterClasp({
  isOpen = false,
  isDragging = false,
  compact = false,
  ariaLabel = '向左拉开铁皮盒子搭扣',
  onKeyDown,
  className,
}: SteelCanisterClaspProps) {
  return (
    <div
      className={cn(
        'steel-clasp',
        isOpen && 'is-open',
        isDragging && 'is-dragging',
        compact && 'is-compact',
        className
      )}
      role="button"
      tabIndex={0}
      aria-label={ariaLabel}
      onKeyDown={onKeyDown}
    >
      {/* 冲压暗铁皮铆钉座板 */}
      <span className="steel-clasp-plate" aria-hidden="true">
        <span className="steel-clasp-rivet top" />
        <span className="steel-clasp-rivet bottom" />
        <span className="steel-clasp-hinge-bar" />
      </span>

      {/* 锻铁丝弹簧卡扣拉环（SVG 精确描摹弯折锈铁丝与金属磨损高光） */}
      <span className="steel-clasp-bail-wrap" aria-hidden="true">
        <svg viewBox="0 0 38 56" className="steel-clasp-bail-svg" fill="none">
          {/* 铁丝底层投影 */}
          <path
            d="M4 11 H23 C30 11 33 15 33 21 V35 C33 41 30 45 23 45 H4"
            stroke="rgba(5, 4, 3, 0.88)"
            strokeWidth="6.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* 氧化枪灰铁丝主体 */}
          <path
            d="M4 10 H23 C29.5 10 32.5 14 32.5 20.5 V34.5 C32.5 41 29.5 45 23 45 H4"
            stroke="#595d5f"
            strokeWidth="4.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* 铁锈与棱边磨损高光 */}
          <path
            d="M6 9.5 H22.5 C28.5 9.5 31.4 13.2 31.4 19.5 V28"
            stroke="#9a7251"
            strokeWidth="1.35"
            strokeLinecap="round"
          />
          <path
            d="M11 9.2 H21 C26 9.2 29.5 11.4 30.8 15"
            stroke="rgba(224, 212, 192, 0.55)"
            strokeWidth="0.9"
            strokeLinecap="round"
          />
          {/* 中部防滑滚花刻槽 */}
          <line x1="29.5" y1="24" x2="34.5" y2="24" stroke="#241e19" strokeWidth="1.2" />
          <line x1="29.5" y1="27.5" x2="34.5" y2="27.5" stroke="#241e19" strokeWidth="1.2" />
          <line x1="29.5" y1="31" x2="34.5" y2="31" stroke="#241e19" strokeWidth="1.2" />
        </svg>
      </span>
    </div>
  );
}
