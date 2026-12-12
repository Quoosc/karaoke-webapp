import { useQuery } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';

import {
  Button,
  Card,
  ErrorState,
  LoadingState,
  Money,
  PageHeader,
  StatusChip,
} from '../components/ui';
import { api, problemMessage, requireData } from '../lib/api';
import { formatDateTime } from '../lib/format';

export function OwnerShiftDetailPage() {
  const { shiftId = '' } = useParams();
  const navigate = useNavigate();
  const query = useQuery({
    queryKey: ['shift', shiftId],
    queryFn: async () =>
      requireData(await api.GET('/shifts/{shiftId}', { params: { path: { shiftId } } })),
  });

  if (query.isPending) return <LoadingState label="Đang tải chi tiết ca…" />;
  if (query.error) return <ErrorState message={problemMessage(query.error)} />;
  const shift = query.data;

  return (
    <>
      <PageHeader
        eyebrow="Chi tiết ca bất biến"
        title={`Ca #${shift.shiftNo}`}
        description={`Ngày kinh doanh ${shift.businessDate}`}
        actions={<StatusChip state={shift.status}>{shift.status}</StatusChip>}
      />
      <Button className="button-ghost" onClick={() => navigate('/owner/shifts')}>
        ← Danh sách ca
      </Button>
      <div className="metric-grid">
        <Card>
          <span>Mở lúc</span>
          <strong>{formatDateTime(shift.openedAt)}</strong>
        </Card>
        <Card>
          <span>Đóng lúc</span>
          <strong>{formatDateTime(shift.closedAt)}</strong>
        </Card>
        <Card>
          <span>Tiền đầu ca</span>
          <Money value={shift.openingCashVnd} />
        </Card>
        <Card>
          <span>Tổng doanh thu</span>
          <Money value={shift.totalRevenueVnd ?? '0'} />
        </Card>
      </div>
      <Card className="detail-card">
        <div className="summary-grid">
          <ShiftMetric label="Hóa đơn tiền mặt" value={shift.cashInvoiceCount} />
          <ShiftMoney label="Doanh thu tiền mặt" value={shift.cashRevenueVnd} />
          <ShiftMetric label="Hóa đơn chuyển khoản" value={shift.transferInvoiceCount} />
          <ShiftMoney label="Doanh thu chuyển khoản" value={shift.transferRevenueVnd} />
          <ShiftMoney label="Tiền mặt lý thuyết" value={shift.theoreticalCashVnd} />
          <ShiftMoney label="Tiền mặt thực tế" value={shift.actualCashVnd} />
          <ShiftMoney label="Chênh lệch tiền mặt" value={shift.cashVarianceVnd} />
          <ShiftMetric label="Phiên bản" value={shift.version} />
        </div>
      </Card>
    </>
  );
}

function ShiftMetric({ label, value }: { label: string; value: number | null | undefined }) {
  return (
    <div>
      <span>{label}</span>
      <strong>{value ?? '—'}</strong>
    </div>
  );
}

function ShiftMoney({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div>
      <span>{label}</span>
      {value == null ? <strong>—</strong> : <Money value={value} />}
    </div>
  );
}
