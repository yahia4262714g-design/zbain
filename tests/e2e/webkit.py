#!/usr/bin/python3.12
"""Small WebKit window for the tests. Unlike MiniBrowser it stores data on disk, so closing and
reopening it behaves like closing and reopening the installed app. PROFILE=private stores nothing."""
import os
import gi

gi.require_version('Gtk', '3.0')
gi.require_version('WebKit2', '4.1')
from gi.repository import Gtk, WebKit2  # noqa: E402

profile = os.environ['PROFILE']
if profile == 'private':
    manager = WebKit2.WebsiteDataManager.new_ephemeral()
else:
    manager = WebKit2.WebsiteDataManager(base_data_directory=profile, base_cache_directory=profile + '/cache')
context = WebKit2.WebContext.new_with_website_data_manager(manager)
context.set_automation_allowed(True)


def start(_context, session):
    info = WebKit2.ApplicationInfo.new()
    info.set_name('al-omala-tests')
    session.set_application_info(info)
    session.connect('create-web-view', create)


def create(_session):
    view = WebKit2.WebView(web_context=context, is_controlled_by_automation=True)
    window = Gtk.Window()
    window.set_decorated(False)
    window.set_default_size(390, 844)
    window.add(view)
    window.connect('destroy', Gtk.main_quit)
    view.connect('close', lambda _view: window.destroy())
    window.show_all()
    return view


context.connect('automation-started', start)
Gtk.main()
