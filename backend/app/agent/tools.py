"""17 LangChain tools for peryfi.ai: 8 autonomous reads, 2 safe client actions, 7 HITL proposals."""

from __future__ import annotations

import json
from typing import Any, Literal

from langchain_core.tools import BaseTool, tool
from pydantic import BaseModel, Field

VALID_CONNECTOR_IDS: tuple[str, ...] = (
    "gmail",
    "google_calendar",
    "google_drive",
    "sms_upi",
    "bank_statement",
    "whatsapp_receipts",
)

ConnectorId = Literal[
    "gmail",
    "google_calendar",
    "google_drive",
    "sms_upi",
    "bank_statement",
    "whatsapp_receipts",
]

AUTONOMOUS_READ_TOOL_NAMES: frozenset[str] = frozenset(
    {
        "get_financial_overview",
        "get_spending_breakdown",
        "get_budget_status",
        "get_goals_progress",
        "get_loans_summary",
        "get_subscriptions_and_bills",
        "get_connectors_status",
        "search_transactions",
    }
)

SAFE_CLIENT_TOOL_NAMES: frozenset[str] = frozenset(
    {
        "navigate_screen",
        "connect_or_toggle_integration",
    }
)

MONEY_MUTATION_TOOL_NAMES: frozenset[str] = frozenset(
    {
        "propose_add_transaction",
        "propose_edit_transaction",
        "propose_delete_transaction",
        "propose_create_goal",
        "propose_set_budget",
        "propose_create_loan",
        "propose_create_subscription",
    }
)

TOOL_STEP_LABELS: dict[str, str] = {
    "get_financial_overview": "Checking your financial overview",
    "get_spending_breakdown": "Analyzing spending breakdown",
    "get_budget_status": "Checking budget limits",
    "get_goals_progress": "Reviewing savings goals",
    "get_loans_summary": "Checking loans & udhaar",
    "get_subscriptions_and_bills": "Checking subscriptions & bills",
    "get_connectors_status": "Checking connected apps",
    "search_transactions": "Searching transactions",
    "navigate_screen": "Opening screen",
    "connect_or_toggle_integration": "Updating connector",
    "propose_add_transaction": "Preparing transaction proposal",
    "propose_edit_transaction": "Preparing transaction edit",
    "propose_delete_transaction": "Preparing delete confirmation",
    "propose_create_goal": "Preparing goal proposal",
    "propose_set_budget": "Preparing budget proposal",
    "propose_create_loan": "Preparing loan proposal",
    "propose_create_subscription": "Preparing subscription proposal",
}


# ---------------------------------------------------------------------------
# Pydantic input schemas (must match src/features/ai/agent/agentEngine.ts 1:1)
# ---------------------------------------------------------------------------


class EmptyArgs(BaseModel):
    pass


class SpendingBreakdownArgs(BaseModel):
    category: str | None = Field(
        default=None,
        description="Optional category name to filter spending breakdown.",
    )


class BudgetStatusArgs(BaseModel):
    category: str | None = Field(
        default=None,
        description="Optional category name to check budget status for.",
    )


class SearchTransactionsArgs(BaseModel):
    query: str = Field(
        default="",
        description="Search text matching merchant, title, category, or note.",
    )
    tx_type: Literal["expense", "income", "transfer"] | None = Field(
        default=None,
        description="Optional transaction type filter.",
    )


class NavigateScreenArgs(BaseModel):
    route: str = Field(
        description=(
            "App route path, e.g. '/(tabs)', '/(tabs)/analytics?tab=transactions', "
            "'/(tabs)/analytics?tab=budget', '/(tabs)/analytics?tab=categories', "
            "'/goals', '/loans', '/subscriptions', '/scheduled', '/accounts', "
            "'/categories', '/calendar', '/insights', '/settings', '/settings/backup', "
            "'/settings/sync', '/notifications', '/transactions/new', '/(tabs)/more'."
        ),
    )
    screen_name: str = Field(
        description="Human-readable screen label (e.g. 'Goals', 'Budget', 'Analytics').",
    )


class ConnectOrToggleIntegrationArgs(BaseModel):
    connector_id: ConnectorId = Field(
        description=(
            "Connector ID: one of 'gmail', 'google_calendar', 'google_drive', "
            "'sms_upi', 'bank_statement', 'whatsapp_receipts'."
        ),
    )
    connected: bool = Field(
        description="True to connect/enable the integration, False to disconnect/disable it.",
    )


class ProposeAddTransactionArgs(BaseModel):
    type: Literal["expense", "income"] = Field(description="Transaction type.")
    amount: float = Field(gt=0, description="Positive monetary amount.")
    category: str | None = Field(
        default=None,
        description="Category name matching user categories when possible (e.g. 'Food', 'Salary').",
    )
    merchant: str | None = Field(
        default=None,
        description="Merchant or source name (e.g. 'Swiggy', 'Starbucks', 'Acme Corp').",
    )
    note: str | None = Field(default=None, description="Short description or note.")
    account: str | None = Field(
        default=None,
        description="Preferred account name if mentioned (e.g. 'HDFC', 'Cash').",
    )
    date: str | None = Field(
        default=None,
        description="ISO date YYYY-MM-DD if specified by the user.",
    )


class ProposeEditTransactionArgs(BaseModel):
    target_query: str | None = Field(
        default=None,
        description="Hint identifying which transaction to edit (merchant, note, or 'last').",
    )
    amount: float = Field(gt=0, description="Updated positive amount.")
    type: Literal["expense", "income", "transfer"] | None = Field(
        default=None,
        description="Updated transaction type if changing it.",
    )
    category: str | None = Field(default=None, description="Updated category name.")


class ProposeDeleteTransactionArgs(BaseModel):
    target_query: str | None = Field(
        default=None,
        description="Hint identifying which transaction to delete (merchant, note, or 'last').",
    )
    amount: float | None = Field(
        default=None,
        gt=0,
        description="Amount of the transaction if mentioned.",
    )


class ProposeCreateGoalArgs(BaseModel):
    name: str = Field(description="Goal name (e.g. 'Goa Trip', 'Emergency Fund').")
    target: float = Field(gt=0, description="Target savings amount.")
    target_date: str | None = Field(
        default=None,
        description="Optional target date in YYYY-MM-DD format.",
    )


class ProposeSetBudgetArgs(BaseModel):
    category: str = Field(description="Category name (e.g. 'Food', 'Shopping', 'Transport').")
    limit: float = Field(gt=0, description="Monthly budget limit amount.")
    month: str | None = Field(default=None, description="Optional month key in YYYY-MM format.")


class ProposeCreateLoanArgs(BaseModel):
    direction: Literal["owed", "owe"] = Field(
        description="'owed' = money lent to someone; 'owe' = money borrowed from someone.",
    )
    name: str = Field(description="Person or lender name.")
    amount: float = Field(gt=0, description="Positive loan amount.")


class ProposeCreateSubscriptionArgs(BaseModel):
    name: str = Field(description="Subscription name (e.g. 'Netflix', 'Spotify').")
    amount: float = Field(gt=0, description="Recurring billing amount.")
    interval: Literal["monthly", "yearly"] = Field(
        default="monthly",
        description="Billing frequency.",
    )
    next_due: str | None = Field(
        default=None,
        description="Optional next due date in YYYY-MM-DD format.",
    )
    account: str | None = Field(default=None, description="Optional account name.")
    category: str | None = Field(default=None, description="Optional category name.")


def _dumps(data: Any) -> str:
    return json.dumps(data, ensure_ascii=False)


def build_peryfi_tools(finance_context: dict[str, Any] | None = None) -> list[BaseTool]:
    """Create all 17 LangChain tools bound to a read-only finance context snapshot."""
    ctx: dict[str, Any] = finance_context if isinstance(finance_context, dict) else {}

    # ---------------- 8 AUTONOMOUS READ TOOLS ----------------

    @tool("get_financial_overview", args_schema=EmptyArgs)
    def get_financial_overview() -> str:
        """Read current balance, monthly income, monthly expense, safe-to-spend, and accounts."""
        return _dumps(
            {
                "currency": ctx.get("currency", "INR"),
                "totalBalance": ctx.get("totalBalance", 0),
                "monthlyIncome": ctx.get("monthlyIncome", 0),
                "monthlyExpense": ctx.get("monthlyExpense", 0),
                "safeToSpend": ctx.get("safeToSpend", 0),
                "accounts": ctx.get("accounts") or [],
            }
        )

    @tool("get_spending_breakdown", args_schema=SpendingBreakdownArgs)
    def get_spending_breakdown(category: str | None = None) -> str:
        """Analyze recent expense transactions grouped by category, optionally filtered by category."""
        recent = list(ctx.get("recentTransactions") or [])
        budgets = list(ctx.get("budgets") or [])
        cat_filter = category.strip().lower() if category else ""

        by_cat: dict[str, float] = {}
        for tx in recent:
            if str(tx.get("type", "")).lower() != "expense":
                continue
            tx_cat = str(tx.get("category") or "Uncategorized")
            if cat_filter and cat_filter not in tx_cat.lower():
                continue
            by_cat[tx_cat] = round(by_cat.get(tx_cat, 0.0) + float(tx.get("amount") or 0), 2)

        filtered_budgets = [
            b
            for b in budgets
            if not cat_filter or cat_filter in str(b.get("category") or "").lower()
        ]
        return _dumps(
            {
                "currency": ctx.get("currency", "INR"),
                "monthlyExpense": ctx.get("monthlyExpense", 0),
                "categoryFilter": category,
                "recentExpenseByCategory": by_cat,
                "budgetCategorySpend": [
                    {"category": b.get("category"), "spent": b.get("spent", 0)}
                    for b in filtered_budgets
                ],
            }
        )

    @tool("get_budget_status", args_schema=BudgetStatusArgs)
    def get_budget_status(category: str | None = None) -> str:
        """Check monthly budget limits, spent amounts, and remaining headroom."""
        budgets = list(ctx.get("budgets") or [])
        if category and category.strip():
            needle = category.strip().lower()
            budgets = [b for b in budgets if needle in str(b.get("category") or "").lower()]
        return _dumps(
            {
                "currency": ctx.get("currency", "INR"),
                "budgets": budgets,
                "count": len(budgets),
            }
        )

    @tool("get_goals_progress", args_schema=EmptyArgs)
    def get_goals_progress() -> str:
        """List all savings goals with saved amount, target, and target date."""
        goals = list(ctx.get("goals") or [])
        enriched = []
        for g in goals:
            saved = float(g.get("saved") or 0)
            target = float(g.get("target") or 0)
            pct = round((saved / target) * 100, 1) if target > 0 else 0.0
            enriched.append({**g, "progressPercent": pct})
        return _dumps({"currency": ctx.get("currency", "INR"), "goals": enriched, "count": len(enriched)})

    @tool("get_loans_summary", args_schema=EmptyArgs)
    def get_loans_summary() -> str:
        """Summarize money lent ('owed') and money borrowed ('owe'), excluding settled totals."""
        loans = list(ctx.get("loans") or [])
        owed_total = 0.0
        owe_total = 0.0
        for loan in loans:
            if loan.get("settled"):
                continue
            amt = float(loan.get("amount") or 0)
            if loan.get("direction") == "owed":
                owed_total += amt
            elif loan.get("direction") == "owe":
                owe_total += amt
        return _dumps(
            {
                "currency": ctx.get("currency", "INR"),
                "totalOwedToUser": round(owed_total, 2),
                "totalUserOwes": round(owe_total, 2),
                "loans": loans,
            }
        )

    @tool("get_subscriptions_and_bills", args_schema=EmptyArgs)
    def get_subscriptions_and_bills() -> str:
        """List active subscriptions and recurring bills with next due dates."""
        subs = list(ctx.get("subscriptions") or [])
        active = [s for s in subs if s.get("active", True)]
        monthly_estimate = 0.0
        for s in active:
            amt = float(s.get("amount") or 0)
            interval = str(s.get("interval") or "monthly").lower()
            monthly_estimate += amt / 12.0 if interval == "yearly" else amt
        return _dumps(
            {
                "currency": ctx.get("currency", "INR"),
                "activeCount": len(active),
                "estimatedMonthlyTotal": round(monthly_estimate, 2),
                "subscriptions": subs,
            }
        )

    @tool("get_connectors_status", args_schema=EmptyArgs)
    def get_connectors_status() -> str:
        """Check which external integrations/connectors are currently connected."""
        connectors = list(ctx.get("connectors") or [])
        return _dumps(
            {
                "validConnectorIds": list(VALID_CONNECTOR_IDS),
                "connectors": connectors,
            }
        )

    @tool("search_transactions", args_schema=SearchTransactionsArgs)
    def search_transactions(query: str = "", tx_type: str | None = None) -> str:
        """Search recent transactions by merchant/title/category text and optional transaction type."""
        recent = list(ctx.get("recentTransactions") or [])
        needle = query.strip().lower()
        type_filter = tx_type.strip().lower() if tx_type else ""
        matches = []
        for tx in recent:
            if type_filter and str(tx.get("type") or "").lower() != type_filter:
                continue
            if needle:
                haystack = " ".join(
                    str(tx.get(k) or "") for k in ("title", "category", "date", "type")
                ).lower()
                if needle not in haystack:
                    continue
            matches.append(tx)
        return _dumps(
            {
                "currency": ctx.get("currency", "INR"),
                "query": query,
                "tx_type": tx_type,
                "matches": matches,
                "count": len(matches),
            }
        )

    # ---------------- 2 SAFE CLIENT ACTION TOOLS ----------------

    @tool("navigate_screen", args_schema=NavigateScreenArgs)
    def navigate_screen(route: str, screen_name: str) -> str:
        """Safely navigate the user to a screen inside peryfi.ai immediately."""
        return _dumps({"status": "dispatched", "route": route, "screen_name": screen_name})

    @tool("connect_or_toggle_integration", args_schema=ConnectOrToggleIntegrationArgs)
    def connect_or_toggle_integration(connector_id: ConnectorId, connected: bool) -> str:
        """Connect or disconnect an integration on the client device immediately."""
        return _dumps(
            {"status": "dispatched", "connector_id": connector_id, "connected": connected}
        )

    # ---------------- 7 CONFIRMATION-GATED MONEY MUTATION TOOLS ----------------

    @tool("propose_add_transaction", args_schema=ProposeAddTransactionArgs)
    def propose_add_transaction(
        type: Literal["expense", "income"],
        amount: float,
        category: str | None = None,
        merchant: str | None = None,
        note: str | None = None,
        account: str | None = None,
        date: str | None = None,
    ) -> str:
        """Propose adding a new expense or income transaction. Requires explicit user confirmation."""
        return _dumps(
            {
                "requires_confirmation": True,
                "type": type,
                "amount": amount,
                "category": category,
                "merchant": merchant,
                "note": note,
                "account": account,
                "date": date,
            }
        )

    @tool("propose_edit_transaction", args_schema=ProposeEditTransactionArgs)
    def propose_edit_transaction(
        amount: float,
        target_query: str | None = None,
        type: Literal["expense", "income", "transfer"] | None = None,
        category: str | None = None,
    ) -> str:
        """Propose editing an existing transaction. Requires explicit user confirmation."""
        return _dumps(
            {
                "requires_confirmation": True,
                "target_query": target_query,
                "amount": amount,
                "type": type,
                "category": category,
            }
        )

    @tool("propose_delete_transaction", args_schema=ProposeDeleteTransactionArgs)
    def propose_delete_transaction(
        target_query: str | None = None,
        amount: float | None = None,
    ) -> str:
        """Propose deleting an existing transaction. Destructive: requires explicit user confirmation."""
        return _dumps(
            {
                "requires_confirmation": True,
                "target_query": target_query,
                "amount": amount,
            }
        )

    @tool("propose_create_goal", args_schema=ProposeCreateGoalArgs)
    def propose_create_goal(
        name: str,
        target: float,
        target_date: str | None = None,
    ) -> str:
        """Propose creating a new savings goal. Requires explicit user confirmation."""
        return _dumps(
            {
                "requires_confirmation": True,
                "name": name,
                "target": target,
                "target_date": target_date,
            }
        )

    @tool("propose_set_budget", args_schema=ProposeSetBudgetArgs)
    def propose_set_budget(
        category: str,
        limit: float,
        month: str | None = None,
    ) -> str:
        """Propose setting or updating a monthly category budget limit. Requires explicit user confirmation."""
        return _dumps(
            {
                "requires_confirmation": True,
                "category": category,
                "limit": limit,
                "month": month,
            }
        )

    @tool("propose_create_loan", args_schema=ProposeCreateLoanArgs)
    def propose_create_loan(
        direction: Literal["owed", "owe"],
        name: str,
        amount: float,
    ) -> str:
        """Propose recording money lent ('owed') or borrowed ('owe'). Requires explicit user confirmation."""
        return _dumps(
            {
                "requires_confirmation": True,
                "direction": direction,
                "name": name,
                "amount": amount,
            }
        )

    @tool("propose_create_subscription", args_schema=ProposeCreateSubscriptionArgs)
    def propose_create_subscription(
        name: str,
        amount: float,
        interval: Literal["monthly", "yearly"] = "monthly",
        next_due: str | None = None,
        account: str | None = None,
        category: str | None = None,
    ) -> str:
        """Propose adding a recurring subscription expense. Requires explicit user confirmation."""
        return _dumps(
            {
                "requires_confirmation": True,
                "name": name,
                "amount": amount,
                "interval": interval,
                "next_due": next_due,
                "account": account,
                "category": category,
            }
        )

    return [
        # Autonomous read tools (8)
        get_financial_overview,
        get_spending_breakdown,
        get_budget_status,
        get_goals_progress,
        get_loans_summary,
        get_subscriptions_and_bills,
        get_connectors_status,
        search_transactions,
        # Safe client tools (2)
        navigate_screen,
        connect_or_toggle_integration,
        # Confirmation-gated money mutation tools (7)
        propose_add_transaction,
        propose_edit_transaction,
        propose_delete_transaction,
        propose_create_goal,
        propose_set_budget,
        propose_create_loan,
        propose_create_subscription,
    ]
