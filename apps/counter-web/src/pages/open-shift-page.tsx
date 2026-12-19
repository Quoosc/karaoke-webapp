import { useForm } from 'react-hook-form';
import { useQuery } from '@tanstack/react-query';
import { Navigate, useNavigate } from 'react-router-dom';
import { useState } from 'react';
import { z } from 'zod';

import { useAuth } from '../auth/use-auth';
import { Button, Card, Field, Modal, Money } from '../components/ui';
import { CounterIcon } from '../components/counter-icon';
import { useCommandIntent } from '../hooks/use-command-intent';
import { api, commandHeaders, problemMessage, requireData } from '../lib/api';
import { formatMoney } from '../lib/format';

const schema = z.object({
  openingCashVnd: z.string().regex(/^(0|[1-9][0-9]*)$/, 'Nhập số tiền nguyên không âm'),
});
type Input = z.infer<typeof schema>;

export function OpenShiftPage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const commands = useCommandIntent();
  const [reviewAmount, setReviewAmount] = useState<string | null>(null);
  const form = useForm<Input>({ defaultValues: { openingCashVnd: '0' } });
  const bootstrap = useQuery({
    queryKey: ['operations', 'bootstrap', 'open-shift'],
    queryFn: async () => requireData(await api.GET('/operations/bootstrap')),
    staleTime: 15_000,
  });

  if (auth.session?.user.role === 'OWNER') return <Navigate to="/owner" replace />;
  if (auth.session?.currentShift) return <Navigate to="/rooms" replace />;

  const submit = form.handleSubmit(async (rawBody) => {
    const parsed = schema.safeParse(rawBody);
    if (!parsed.success) {
      form.setError('openingCashVnd', {
        message: parsed.error.issues[0]?.message ?? 'Giá trị không hợp lệ',
      });
      return;
    }
    setReviewAmount(parsed.data.openingCashVnd);
  });

  const confirmOpenShift = async () => {
    if (reviewAmount === null) return;
    try {
      await commands.execute('open-shift', async (idempotencyKey) =>
        requireData(
          await api.POST('/shifts', {
            body: { openingCashVnd: reviewAmount },
            params: { header: commandHeaders({ idempotent: true, idempotencyKey }) },
          }),
        ),
      );
      await auth.refresh();
      navigate('/rooms', { replace: true });
    } catch (error) {
      form.setError('root', { message: problemMessage(error) });
    }
  };

  return (
    <main className="gate-page">
      <Card className="gate-card">
        <header className="gate-heading">
          <span className="gate-icon">
            <CounterIcon name="clock" />
          </span>
          <p className="eyebrow">Bắt đầu ca làm việc</p>
          <h1>Nhập tiền mặt đầu ca</h1>
          <p>Mọi thao tác quầy được khóa cho đến khi ca mở thành công trên máy chủ.</p>
        </header>
        <div className="gate-content">
          <dl className="gate-meta">
            <div>
              <dt>Thu ngân</dt>
              <dd>{auth.session?.user.displayName}</dd>
            </div>
            <div>
              <dt>Thời gian máy chủ</dt>
              <dd>
                {bootstrap.isPending
                  ? 'Đang đồng bộ…'
                  : bootstrap.data
                    ? new Intl.DateTimeFormat('vi-VN', {
                        dateStyle: 'full',
                        timeStyle: 'short',
                        timeZone: 'Asia/Ho_Chi_Minh',
                      }).format(new Date(bootstrap.data.serverTime))
                    : 'Chưa thể đồng bộ giờ máy chủ'}
              </dd>
            </div>
            <div>
              <dt>Ngày kinh doanh</dt>
              <dd>Hệ thống xác lập khi mở ca</dd>
            </div>
          </dl>
          <form onSubmit={submit}>
            <Field
              label="Tiền mặt đầu ca"
              hint="Đơn vị VND, không dùng dấu phân cách"
              error={form.formState.errors.openingCashVnd?.message}
            >
              <input
                className="input money-input"
                inputMode="numeric"
                {...form.register('openingCashVnd')}
              />
            </Field>
            <div className="amount-presets" aria-label="Chọn nhanh tiền đầu ca">
              {['0', '500000', '1000000', '2000000'].map((amount) => (
                <button
                  key={amount}
                  type="button"
                  onClick={() => form.setValue('openingCashVnd', amount)}
                >
                  {formatMoney(amount)}
                </button>
              ))}
            </div>
            {form.formState.errors.root ? (
              <div className="form-alert">{form.formState.errors.root.message}</div>
            ) : null}
            <Button
              className="button-primary button-wide"
              type="submit"
              disabled={form.formState.isSubmitting}
            >
              Mở ca và bắt đầu làm việc
            </Button>
            <Button
              className="button-ghost button-wide"
              type="button"
              disabled={form.formState.isSubmitting}
              onClick={() =>
                void auth
                  .logout()
                  .then(() => navigate('/login', { replace: true }))
                  .catch((error: unknown) =>
                    form.setError('root', { message: problemMessage(error) }),
                  )
              }
            >
              Đăng xuất tài khoản này
            </Button>
          </form>
        </div>
      </Card>
      <Modal
        open={reviewAmount !== null}
        title="Xác nhận tiền mặt đầu ca"
        description="Kiểm đếm lại trước khi mở ca. Ngày kinh doanh và thời điểm mở do máy chủ xác lập."
        busy={commands.isPending}
        onClose={() => setReviewAmount(null)}
        footer={
          <>
            <Button className="button-secondary" onClick={() => setReviewAmount(null)}>
              Nhập lại
            </Button>
            <Button
              className="button-primary"
              disabled={commands.isPending}
              onClick={() => void confirmOpenShift()}
            >
              {commands.isPending ? 'Đang mở ca…' : 'Xác nhận mở ca'}
            </Button>
          </>
        }
      >
        <div className="summary-grid">
          <div>
            <span>Thu ngân</span>
            <strong>{auth.session?.user.displayName}</strong>
          </div>
          <div>
            <span>Tiền đầu ca</span>
            <Money value={reviewAmount ?? '0'} />
          </div>
        </div>
      </Modal>
    </main>
  );
}
