import { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Alert, App as AntApp, Button, Drawer, Segmented, Skeleton, Statistic } from 'antd';
import { motion } from 'framer-motion';
import { Plus, Wallet } from 'lucide-react';
import cardsWallet from '../assets/cards-wallet.svg';
import AppHeader from '../components/AppHeader';
import CreditCardVisual from '../components/CreditCardVisual';
import DuesTable from '../components/DuesTable';
import AccountModal from '../components/AccountModal';
import ExpenseModal from '../components/ExpenseModal';
import PaymentModal from '../components/PaymentModal';
import TransferBetweenAccountsModal, { type TransferFormValues } from '../components/TransferBetweenAccountsModal';
import SavingsModal, { type SavingsFormValues, type TransferValues as SavingsTransferValues } from '../components/SavingsModal';
import type { PaymentSourceInput } from '../hooks/useFetch';
import { api, useFetch } from '../hooks/useFetch';
import type { Account, Due, Expense } from '../types';
import { formatCurrency } from '../utils/format';

export default function AccountsPage() {
    const { message, modal } = AntApp.useApp();
    const location = useLocation();
    const accounts = useFetch(api.accounts.list);

    const [accountModalOpen, setAccountModalOpen] = useState(false);
    const [editingAccount, setEditingAccount] = useState<Account | null>(null);
    const [statementAccountId, setStatementAccountId] = useState<number | null>(null);
    const statement = useFetch(
        () => (statementAccountId ? api.accounts.statement(statementAccountId) : Promise.resolve(null)),
        [statementAccountId]
    );
    const [payingDue, setPayingDue] = useState<Due | null>(null);
    const [payStatementOpen, setPayStatementOpen] = useState(false);
    const savings = useFetch(api.savings.get);
    const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
    const [expenseModalOpen, setExpenseModalOpen] = useState(false);
    const [sortMode, setSortMode] = useState<'pago' | 'creacion'>('pago');
    const categories = useFetch(api.expenseCategories.list);
    const banks = useFetch(api.banks.list);
    const [savingsModalOpen, setSavingsModalOpen] = useState(false);
    const [transferOpen, setTransferOpen] = useState(false);

    const sortedAccounts = useMemo(() => {
        const list = [...(accounts.data ?? [])];
        if (sortMode === 'pago') {
            // El backend ya ordena crédito por fecha límite de pago; replicamos
            // el criterio por si el toggle cambia o el orden llegase mezclado.
            list.sort((a, b) => {
                if (a.type === 'credito' && b.type === 'credito') {
                    return (a.days_until_payment ?? 9999) - (b.days_until_payment ?? 9999);
                }
                if (a.type === 'credito') return -1;
                if (b.type === 'credito') return 1;
                return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
            });
        } else {
            list.sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
        }
        return list;
    }, [accounts.data, sortMode]);

    // Abrir el drawer si se llegó desde el dashboard (state.openAccountId)
    useEffect(() => {
        const state = location.state as { openAccountId?: number } | null;
        if (state?.openAccountId) {
            setStatementAccountId(state.openAccountId);
            window.history.replaceState({}, '');
        }
    }, [location.state]);

    const handleError = (e: unknown) => message.error(e instanceof Error ? e.message : 'Error inesperado');

    const submitAccount = async (payload: Record<string, unknown>, editingId: number | null) => {
        try {
            if (editingId) {
                await api.accounts.update(editingId, payload);
                message.success('Cuenta actualizada');
            } else {
                await api.accounts.create(payload);
                message.success('Cuenta creada');
            }
            setAccountModalOpen(false);
            setEditingAccount(null);
            await accounts.reload();
        } catch (e) {
            handleError(e);
        }
    };

    const deleteAccount = async (account: Account) => {
        try {
            await api.accounts.remove(account.id);
            message.success('Cuenta eliminada');
            await accounts.reload();
        } catch (e) {
            handleError(e);
        }
    };

    const submitPayStatement = async (amount: number | 'full', source: PaymentSourceInput) => {
        if (!statementAccountId) return;
        try {
            await api.accounts.pay(statementAccountId, { amount, ...source });
            message.success('Pago registrado');
            setPayStatementOpen(false);
            await accounts.reload();
            await statement.reload();
            await savings.reload();
        } catch (e) {
            handleError(e);
        }
    };

    const submitPayDue = async (amount: number | 'full', source: PaymentSourceInput) => {
        if (!payingDue) return;
        try {
            await api.dues.pay(payingDue.id, {
                amount: amount === 'full' ? undefined : amount,
                ...source,
            });
            message.success('Pago registrado');
            setPayingDue(null);
            await accounts.reload();
            await statement.reload();
            await savings.reload();
        } catch (e) {
            handleError(e);
        }
    };

    /** Abre el modal de edición del gasto al que pertenece la mensualidad. */
    const editExpenseFromDue = async (due: Due) => {
        try {
            const expense = await api.expenses.getById(due.expense_id);
            setEditingExpense(expense);
            setExpenseModalOpen(true);
        } catch (e) {
            handleError(e);
        }
    };

    /** Confirmación en modal antes de eliminar el gasto. */
    const deleteExpenseFromDue = (due: Due) => {
        modal.confirm({
            title: `¿Eliminar "${due.expense_name}"?`,
            content:
                'Se eliminan también sus mensualidades pendientes. Los pagos ya hechos se conservan en el historial. Esta acción no se puede deshacer.',
            okText: 'Sí, eliminar',
            cancelText: 'Cancelar',
            okButtonProps: { danger: true },
            onOk: async () => {
                try {
                    await api.expenses.remove(due.expense_id);
                    message.success('Gasto eliminado');
                    await accounts.reload();
                    await statement.reload();
                } catch (e) {
                    handleError(e);
                }
            },
        });
    };

    const submitTransfer = async (values: TransferFormValues) => {
        try {
            await api.transfers.create(values);
            message.success('Traspaso realizado');
            setTransferOpen(false);
            await accounts.reload();
            await savings.reload();
        } catch (e) {
            handleError(e);
        }
    };

    const submitSetSavings = async (values: SavingsFormValues) => {
        try {
            await api.savings.update(values);
            message.success('Ahorros actualizados');
            setSavingsModalOpen(false);
            await savings.reload();
        } catch (e) {
            handleError(e);
        }
    };

    const submitSavingsTransfer = async (values: SavingsTransferValues) => {
        try {
            await api.transfers.create(values);
            message.success('Traspaso realizado');
            setSavingsModalOpen(false);
            await savings.reload();
            await accounts.reload();
        } catch (e) {
            handleError(e);
        }
    };

    const submitEditExpense = async (payload: Record<string, unknown>, editingId: number | null) => {
        if (!editingId) return;
        try {
            await api.expenses.update(editingId, payload);
            message.success('Gasto actualizado');
            setExpenseModalOpen(false);
            setEditingExpense(null);
            await accounts.reload();
            await statement.reload();
        } catch (e) {
            handleError(e);
        }
    };

    const statementData = statement.data;

    return (
        <div className="flex flex-col min-h-screen bg-background-light">
            <AppHeader icon={<img src={cardsWallet} alt="" className="w-6 h-6" />} subtitle="Finanzas" title="Cuentas y Tarjetas" />

            <main className="flex-1 px-4 py-6 space-y-6 max-w-5xl w-full mx-auto">
                {accounts.error && <Alert type="error" showIcon message={accounts.error} />}

                <div className="flex items-center justify-between flex-wrap gap-3">
                    <h3 className="text-lg font-bold text-slate-800">Todas mis cuentas</h3>
                    <div className="flex items-center gap-3">
                        <Segmented
                            value={sortMode}
                            onChange={(v) => setSortMode(v as 'pago' | 'creacion')}
                            options={[
                                { label: 'Por fecha de pago', value: 'pago' },
                                { label: 'Como las agregué', value: 'creacion' },
                            ]}
                        />
                        <Button
                            icon={<Plus className="w-4 h-4" />}
                            onClick={() => setTransferOpen(true)}
                            className="!text-primary !bg-primary/5 !rounded-full !font-bold !text-sm !px-3"
                        >
                            Traspasar
                        </Button>
                        <Button
                            type="primary"
                            icon={<Plus className="w-4 h-4" />}
                            onClick={() => {
                                setEditingAccount(null);
                                setAccountModalOpen(true);
                            }}
                            className="!rounded-full !font-bold"
                        >
                            Nueva Cuenta
                        </Button>
                    </div>
                </div>

                {/* Ahorros */}
                {savings.data && (
                    <motion.section initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="mb-8">
                        <div className="flex items-center justify-between mb-3">
                            <h4 className="text-sm font-bold uppercase tracking-wide text-slate-500">Ahorros</h4>
                            <Button size="small" icon={<Plus className="w-3.5 h-3.5" />} onClick={() => setSavingsModalOpen(true)}>
                                Administrar
                            </Button>
                        </div>
                        <div className="bg-white rounded-xl border border-border-subtle shadow-sm p-4 space-y-3">
                            <div className="flex items-center justify-between">
                                <span className="text-sm font-bold text-slate-900">Total en ahorros</span>
                                <span className="text-lg font-extrabold text-primary">{formatCurrency(savings.data.total_amount)}</span>
                            </div>
                            {(savings.data.total_amount && Number(savings.data.total_amount) !== Number(savings.data.total_amount)) && null}
                            {sortedAccounts
                                .filter((a) => a.linked_to_savings)
                                .map((a) => (
                                    <div key={a.id} className="flex items-center justify-between text-xs bg-slate-50 rounded-lg px-3 py-2">
                                        <span className="font-semibold text-slate-600 flex items-center gap-1.5">
                                            <Wallet className="w-3.5 h-3.5 text-primary" /> {a.name} (débito vinculada)
                                        </span>
                                        <span className="font-bold text-primary">{formatCurrency(a.balance)}</span>
                                    </div>
                                ))}
                            <p className="text-[10px] text-slate-400">
                                Los débitos vinculadas cuentan como parte de tus ahorros totales; puedes sacar de ahorros hacia una tarjeta cuando lo necesites.
                            </p>
                        </div>
                    </motion.section>
                )}

                {accounts.loading ? (
                    <Skeleton active paragraph={{ rows: 4 }} />
                ) : sortedAccounts.length === 0 ? null : (
                    <div className="space-y-7">
                        {/* Efectivo (sin banco) */}
                        {sortedAccounts.filter((a) => a.type === 'efectivo').length > 0 && (
                            <section>
                                <h4 className="text-sm font-bold uppercase tracking-wide text-slate-500 mb-3">Efectivo</h4>
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                                    {sortedAccounts.filter((a) => a.type === 'efectivo').map((account, i) => (
                                        <motion.div key={account.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05, duration: 0.3 }}>
                                            <CreditCardVisual
                                                account={account}
                                                onOpen={() => setStatementAccountId(account.id)}
                                                onEdit={() => {
                                                    setEditingAccount(account);
                                                    setAccountModalOpen(true);
                                                }}
                                                onDelete={() => deleteAccount(account)}
                                            />
                                        </motion.div>
                                    ))}
                                </div>
                            </section>
                        )}

                        {/* Bancos */}
                        {(banks.data ?? []).map((bank) => {
                            const cards = sortedAccounts.filter((a) => a.bank_id === bank.id);
                            if (cards.length === 0) return null;
                            const bankDebt = cards.reduce((acc, c) => acc + Number(c.pending_debt ?? 0), 0);
                            return (
                                <section key={bank.id}>
                                    <div className="flex items-center justify-between mb-3">
                                        <h4 className="text-sm font-bold uppercase tracking-wide text-slate-700 flex items-center gap-2">
                                            <span className="size-3 rounded-full" style={{ background: bank.color ?? '#94a3b8' }} />
                                            {bank.name}
                                            <span className="text-slate-400 font-medium normal-case">• {cards.length} tarjeta{cards.length === 1 ? '' : 's'}</span>
                                        </h4>
                                        {bankDebt > 0 && (
                                            <span className="text-xs font-bold text-danger">{formatCurrency(bankDebt)} de deuda</span>
                                        )}
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                                        {cards.map((account, i) => (
                                            <motion.div key={account.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05, duration: 0.3 }}>
                                                <CreditCardVisual
                                                    account={account}
                                                    onOpen={() => setStatementAccountId(account.id)}
                                                    onEdit={() => {
                                                        setEditingAccount(account);
                                                        setAccountModalOpen(true);
                                                    }}
                                                    onDelete={() => deleteAccount(account)}
                                                />
                                            </motion.div>
                                        ))}
                                    </div>
                                </section>
                            );
                        })}

                        {/* Sin banco asignado (crédito/débito) */}
                        {sortedAccounts.filter((a) => a.type !== 'efectivo' && !a.bank_id).length > 0 && (
                            <section>
                                <h4 className="text-sm font-bold uppercase tracking-wide text-slate-500 mb-3">Otras cuentas</h4>
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                                    {sortedAccounts.filter((a) => a.type !== 'efectivo' && !a.bank_id).map((account, i) => (
                                        <motion.div key={account.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05, duration: 0.3 }}>
                                            <CreditCardVisual
                                                account={account}
                                                onOpen={() => setStatementAccountId(account.id)}
                                                onEdit={() => {
                                                    setEditingAccount(account);
                                                    setAccountModalOpen(true);
                                                }}
                                                onDelete={() => deleteAccount(account)}
                                            />
                                        </motion.div>
                                    ))}
                                </div>
                            </section>
                        )}
                    </div>
                )}
            </main>

            {/* Estado de cuenta */}
            <Drawer
                title={statementData ? `Estado de Cuenta — ${statementData.account.name}` : 'Estado de Cuenta'}
                placement="right"
                width={560}
                open={statementAccountId !== null}
                onClose={() => setStatementAccountId(null)}
                destroyOnClose
            >
                {statement.loading ? (
                    <Skeleton active paragraph={{ rows: 8 }} />
                ) : statementData ? (
                    <div className="space-y-5">
                        <div className="grid grid-cols-3 gap-3">
                            <Statistic title="Total del periodo" value={formatCurrency(statementData.totals.total)} valueStyle={{ fontSize: '1.05rem' }} />
                            <Statistic title="Pagado" value={formatCurrency(statementData.totals.paid)} valueStyle={{ fontSize: '1.05rem', color: '#10b981' }} />
                            <Statistic title="Pendiente" value={formatCurrency(statementData.totals.pending)} valueStyle={{ fontSize: '1.05rem', color: '#ef4444' }} />
                        </div>
                        <p className="text-xs text-slate-500 font-semibold">
                            Periodo: {new Date(`${statementData.window.from}T12:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })} —{' '}
                            {new Date(`${statementData.window.to}T12:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' })}
                            {statementData.account.payment_due_day
                                ? ` • Fecha límite de pago: día ${statementData.account.payment_due_day}`
                                : ''}
                        </p>

                        <Button
                            type="primary"
                            block
                            className="!font-bold"
                            disabled={statementData.totals.pending <= 0}
                            onClick={() => setPayStatementOpen(true)}
                        >
                            Pagar Estado de Cuenta
                        </Button>

                        <DuesTable
                            dues={statementData.dues}
                            showAccount={false}
                            onPay={(due) => setPayingDue(due)}
                            onEditExpense={editExpenseFromDue}
                            onDeleteExpense={deleteExpenseFromDue}
                            emptyText="Nada vence en este periodo."
                        />
                    </div>
                ) : (
                    <Alert type="info" message="Selecciona una cuenta" />
                )}
            </Drawer>

            <SavingsModal
                open={savingsModalOpen}
                current={savings.data}
                accounts={accounts.data ?? []}
                onCancel={() => setSavingsModalOpen(false)}
                onSetTotal={submitSetSavings}
                onTransfer={submitSavingsTransfer}
            />
            <AccountModal
                open={accountModalOpen}
                editing={editingAccount}
                banks={banks.data ?? []}
                onBanksChanged={banks.reload}
                onCancel={() => {
                    setAccountModalOpen(false);
                    setEditingAccount(null);
                }}
                onSubmit={submitAccount}
            />
            <PaymentModal
                open={payingDue !== null || payStatementOpen}
                due={payingDue}
                statementPending={payStatementOpen ? (statementData?.totals.pending ?? null) : null}
                targetAccountId={payingDue ? payingDue.account_id : statementAccountId}
                accounts={accounts.data ?? []}
                savingsTotal={savings.data ? Number(savings.data.total_amount) : null}
                onCancel={() => {
                    setPayingDue(null);
                    setPayStatementOpen(false);
                }}
                onSubmit={payingDue ? submitPayDue : submitPayStatement}
            />
            <TransferBetweenAccountsModal
                open={transferOpen}
                accounts={accounts.data ?? []}
                onCancel={() => setTransferOpen(false)}
                onSubmit={submitTransfer}
            />
            <ExpenseModal
                open={expenseModalOpen}
                accounts={accounts.data ?? []}
                categories={categories.data ?? []}
                onCategoriesChanged={categories.reload}
                editing={editingExpense}
                onCancel={() => {
                    setExpenseModalOpen(false);
                    setEditingExpense(null);
                }}
                onSubmit={submitEditExpense}
            />
        </div>
    );
}
