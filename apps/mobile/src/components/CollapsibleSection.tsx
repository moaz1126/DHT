import { useState } from '@lynx-js/react';
import type { ReactNode } from 'react';

interface Props {
  title: string;
  subtitle?: string;
  glyph: string;
  isRtl?: boolean;
  defaultOpen?: boolean;
  children?: ReactNode;
}

/**
 * Calm-clinical accordion used across Settings so the screen reads as a short
 * menu of sections rather than one very long form.
 */
export function CollapsibleSection({
  title,
  subtitle,
  glyph,
  isRtl,
  defaultOpen = false,
  children,
}: Props) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <view className="dht-accordion">
      <view
        className="dht-accordion-head"
        style={{
          flexDirection: isRtl ? 'row-reverse' : 'row',
          ...(open
            ? { backgroundColor: '#F8FCF9', borderBottom: '1px solid #E6ECE8' }
            : {}),
        }}
        bindtap={() => setOpen((value) => !value)}
      >
        <view
          style={{
            display: 'flex',
            flexDirection: isRtl ? 'row-reverse' : 'row',
            alignItems: 'center',
            flex: '1 1 auto',
          }}
        >
          <view className="dht-accordion-icon">
            <text style={{ fontSize: '15px' }}>{glyph}</text>
          </view>
          <view
            className="dht-flex-text-col"
            style={{ marginLeft: '10px', marginRight: '10px' }}
          >
            <text
              className="dht-accordion-title"
              style={{ textAlign: isRtl ? 'right' : 'left' }}
            >
              {title}
            </text>
            {subtitle ? (
              <text
                className="dht-accordion-sub"
                style={{ textAlign: isRtl ? 'right' : 'left' }}
              >
                {subtitle}
              </text>
            ) : null}
          </view>
        </view>
        <text className="dht-accordion-chevron">{open ? '▾' : '›'}</text>
      </view>

      {open ? <view className="dht-accordion-body">{children}</view> : null}
    </view>
  );
}
