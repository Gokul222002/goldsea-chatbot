"""add_user_appearance_settings

Revision ID: c3a7e1f4b902
Revises: 9b4e1c2f7a01
Create Date: 2026-12-23 00:30:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa
from sqlalchemy.engine.reflection import Inspector

revision: str = 'c3a7e1f4b902'
down_revision: Union[str, Sequence[str], None] = '9b4e1c2f7a01'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = Inspector.from_engine(bind)
    existing_tables = inspector.get_table_names()

    if 'user_appearance_settings' not in existing_tables:
        op.create_table(
            'user_appearance_settings',
            sa.Column('user_id', sa.String(length=36), sa.ForeignKey('users.id', ondelete='CASCADE'), primary_key=True),
            sa.Column('settings_json', sa.Text(), nullable=False, server_default='{}'),
            sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index('ix_user_appearance_settings_user_id', 'user_appearance_settings', ['user_id'], unique=True)


def downgrade() -> None:
    bind = op.get_bind()
    inspector = Inspector.from_engine(bind)
    existing_tables = inspector.get_table_names()

    if 'user_appearance_settings' in existing_tables:
        op.drop_index('ix_user_appearance_settings_user_id', table_name='user_appearance_settings')
        op.drop_table('user_appearance_settings')
