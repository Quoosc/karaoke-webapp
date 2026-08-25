import { useForm } from 'react-hook-form';
import { useQuery } from '@tanstack/react-query';
import { Navigate, useNavigate } from 'react-router-dom';
import { z } from 'zod';

import { useAuth } from '../auth/use-auth';
import { Button, Card, Field } from '../components/ui';
import { api, commandHeaders, problemMessage, requireData } from '../lib/api';

const schema = z.object({
  openingCashVnd: z.string().regex(/^(0|[1-9][0-9]*)$/, 'Nhập số tiền nguyên không âm'),
});
type Input = z.infer<typeof schema>;

export function OpenShiftPage() {
  const auth = useAuth();
  const navigate = useNavigate();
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
    try {
      requireData(
        await api.POST('/shifts', {
          body: parsed.data,
          params: { header: commandHeaders({ idempotent: true }) },
        }),
      );
      await auth.refresh();
      navigate('/rooms', { replace: true });
    } catch (error) {
      form.setError('root', { message: problemMessage(error) });
    }
  });

  return (
    <main className="gate-page">
      <Card className="gate-card">
        <span className="gate-icon">◷</span>
        <p className="eyebrow">Bắt đầu ca làm việc</p>
        <h1>Nhập tiền mặt đầu ca</h1>
        <p>Mọi thao tác quầy được khóa cho đến khi ca mở thành công trên máy chủ.</p>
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
          {form.formState.errors.root ? (
            <div className="form-alert">{form.formState.errors.root.message}</div>
          ) : null}
          <Button
            className="button-primary button-wide"
            type="submit"
            disabled={form.formState.isSubmitting}
          >
            {form.formState.isSubmitting ? 'Đang mở ca…' : 'Mở ca và vào sơ đồ phòng'}
          </Button>
        </form>
      </Card>
    </main>
  );
}
