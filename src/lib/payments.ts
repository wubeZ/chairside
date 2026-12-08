import { m } from '#lib/paraglide/messages.js';

type Method = 'cash' | 'card' | 'other';

const labels: Record<Method, () => string> = {
	cash: () => m.payment_method_cash(),
	card: () => m.payment_method_card(),
	other: () => m.payment_method_other()
};

export const methodLabel = (method: Method) => labels[method]();

/** Methods as one phrase in the company's language, such as "Cash and Card". */
export function methodList(methods: Method[], locale: string): string {
	return new Intl.ListFormat(locale, { type: 'conjunction' }).format(methods.map(methodLabel));
}

/** An audit log line for a recorded or removed payment, mentioning the tip if there was one. */
export function paymentEventText(
	event: { action: 'payment_recorded' | 'payment_removed'; actor: string; amount: string },
	tip: string | null
): string {
	const { actor, amount } = event;
	if (event.action === 'payment_recorded') {
		return tip
			? m.audit_payment_recorded_tip({ actor, amount, tip })
			: m.audit_payment_recorded({ actor, amount });
	}
	return tip
		? m.audit_payment_removed_tip({ actor, amount, tip })
		: m.audit_payment_removed({ actor, amount });
}
