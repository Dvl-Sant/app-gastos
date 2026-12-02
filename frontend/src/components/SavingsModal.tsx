import { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Form, Input, InputNumber, Modal, Segmented, Select } from 'antd';
import type { Account } from '../types';
import { formatCurrency } from '../utils/format';

export interface SavingsFormValues {
    total_amount: number;
    currency: string;
}

export interface TransferValues {
    origin_kind: 'savings' | 'account';
    origin_account_id?: number;
    destination_kind: 'savings' | 'account';
    destination_account_id?: number;
    amount: number;
    note?: string;
}

interface Props {
    open: boolean;
    current: { total_amount: string; currency: string } | null;
    accounts: Account[];
    onCancel: () => void;
    onSetTotal: (values: SavingsFormValues) => Promise<void>;
    onTransfer: (values: TransferValues) => Promise<void>;
}

/**
 * Ahorros con dos modos:
 *  - Traspaso bidireccional: Ahorros ↔ cuenta (o entre cuentas)
 *  - Definir el total manualmente
 */
export default function SavingsModal({ open, current, accounts, onCancel, onSetTotal, onTransfer }: Props) {
    const [totalForm] = Form.useForm<SavingsFormValues>();
    const [transferForm] = Form.useForm<{ origin: string; destination: string; amount: number; note?: string }>();
    const [mode, setMode] = useState<'traspaso' | 'total'>('traspaso');
    const [saving, setSaving] = useState(false);

    const savingsTotal = current ? Number(current.total_amount) : 0;

    const originOptions = useMemo(
        () => [
            { value: 'savings', label: `Ahorros — ${formatCurrency(savingsTotal)}` },
            ...accounts
                .filter((a) => a.type === 'efectivo' || a.type === 'debito')
                .map((a) => ({
                    value: String(a.id),
                    label: `${a.name} — saldo ${formatCurrency(a.balance)}`,
                })),
        ],
        [accounts, savingsTotal]
    );

    useEffect(() => {
        if (!open) return;
        totalForm.setFieldsValue({
            total_amount: current ? Number(current.total_amount) : 0,
            currency: current?.currency ?? 'USD',
        });
        transferForm.setFieldsValue({
            origin: 'savings',
            destination: accounts.find((a) => a.type === 'efectivo') ? String(accounts.find((a) => a.type === 'efectivo')!.id) : undefined,
        });
    }, [open, current, accounts, totalForm, transferForm]);

    const handleOk = async () => {
        setSaving(true);
        try {
            if (mode === 'total') {
                const values = await totalForm.validateFields();
                await onSetTotal({ ...values, currency: values.currency || 'USD' });
                totalForm.resetFields();
            } else {
                const values = await transferForm.validateFields();
                const origin = values.origin === 'savings' ? { origin_kind: 'savings' as const } : { origin_kind: 'account' as const, origin_account_id: Number(values.origin) };
                const destination = values.destination === 'savings' ? { destination_kind: 'savings' as const } : { destination_kind: 'account' as const, destination_account_id: Number(values.destination) };
                await onTransfer({ ...origin, ...destination, amount: values.amount, note: values.note });
                transferForm.resetFields();
            }
        } finally {
            setSaving(false);
        }
    };

    return (
        <Modal
            open={open}
            onCancel={onCancel}
            footer={null}
            title="Ahorros"
            centered
            destroyOnClose
        >
            <div className="mt-4 space-y-4">
                <div className="flex items-center justify-between bg-slate-50 rounded-lg p-3">
                    <span className="text-xs font-bold uppercase text-slate-500">Total actual de ahorros</span>
                    <span className="text-sm font-extrabold text-primary">{formatCurrency(savingsTotal)}</span>
                </div>

                <div>
                    <p className="text-xs font-bold uppercase text-slate-500 mb-2">¿Qué quieres hacer?</p>
                    <Segmented
                        block
                        value={mode}
                        onChange={(v) => setMode(v as 'traspaso' | 'total')}
                        options={[
                            { label: 'Traspasar dinero', value: 'traspaso' },
                            { label: 'Definir total', value: 'total' },
                        ]}
                    />
                </div>

                {mode === 'traspaso' ? (
                    <Form form={transferForm} layout="vertical" requiredMark={false}>
                        <Form.Item
                            name="origin"
                            label="Origen"
                            rules={[{ required: true, message: 'Selecciona el origen' }]}
                        >
                            <Select options={originOptions} placeholder="¿De dónde sale el dinero?" />
                        </Form.Item>
                        <Form.Item shouldUpdate={(prev, cur) => prev.origin !== cur.origin} noStyle>
                            {({ getFieldValue }) => {
                                const origin = getFieldValue('origin');
                                const destOptions = originOptions.filter((o) => o.value !== origin);
                                return (
                                    <Form.Item
                                        name="destination"
                                        label="Destino"
                                        rules={[
                                            { required: true, message: 'Selecciona el destino' },
                                            {
                                                validator: () => {
                                                    if (origin && getFieldValue('destination') === origin) {
                                                        return Promise.reject('El origen y el destino no pueden ser la misma cuenta');
                                                    }
                                                    return Promise.resolve();
                                                },
                                            },
                                        ]}
                                    >
                                        <Select options={destOptions} placeholder="¿A dónde va el dinero?" />
                                    </Form.Item>
                                );
                            }}
                        </Form.Item>
                        <Form.Item
                            name="amount"
                            label="Monto a traspasar"
                            rules={[{ required: true, message: 'Ingresa el monto' }]}
                        >
                            <InputNumber min={0.01} step={0.01} className="!w-full !font-semibold" placeholder="0.00" />
                        </Form.Item>
                        <Form.Item name="note" label="Nota (opcional)">
                            <Input placeholder="Ej. ahorro de la quincena" />
                        </Form.Item>
                        <Alert
                            type="info"
                            showIcon
                            message="Puedes traspasar en ambas direcciones: de tus tarjetas hacia ahorros, o sacar de ahorros hacia una tarjeta."
                        />
                        <div className="flex justify-end mt-4">
                            <Button type="primary" loading={saving} onClick={handleOk}>
                                Traspasar
                            </Button>
                        </div>
                    </Form>
                ) : (
                    <Form form={totalForm} layout="vertical" requiredMark={false}>
                        <Form.Item
                            name="total_amount"
                            label="Monto Total"
                            rules={[{ required: true, message: 'Ingresa el monto' }]}
                        >
                            <InputNumber min={0} step={0.01} className="!w-full" placeholder="0.00" />
                        </Form.Item>
                        <Form.Item name="currency" label="Moneda">
                            <Input maxLength={3} placeholder="USD" />
                        </Form.Item>
                        <div className="flex justify-end">
                            <Button type="primary" loading={saving} onClick={handleOk}>
                                Guardar
                            </Button>
                        </div>
                    </Form>
                )}
            </div>
        </Modal>
    );
}
