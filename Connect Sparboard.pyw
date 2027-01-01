"""Local Windows setup. No keys in command arguments, logs, or files."""
import json, os, subprocess, sys, threading, queue, webbrowser
from pathlib import Path
import tkinter as tk
from tkinter import ttk
base=Path(__file__).resolve().parent
origin=json.loads((base/'wrangler.jsonc').read_text())['vars']['PUBLIC_ORIGIN']
owner=os.environ.get('OWNER_EMAIL','').strip()
root=tk.Tk(); root.title('Sparboard | Connect email'); root.configure(bg='#f6f5f1')
root.resizable(False,False)
root.option_add('*Font',('Segoe UI',10))
box=tk.Frame(root,bg='#f6f5f1',padx=26,pady=20); box.pack(fill='both')
def label(text, font=('Segoe UI',10), color='#17243c',gap=4):
 w=tk.Label(box,text=text,fg=color,bg='#f6f5f1',font=font,justify='left',anchor='w',wraplength=530)
 w.pack(fill='x',pady=(gap,3));return w
def link(text,url):
 w=label(text,('Segoe UI',10,'underline'),'#194ac5');w.configure(cursor='hand2');w.bind('<Button-1>',lambda event:webbrowser.open(url))
label('SPARBOARD    /    OWNER SETUP',('Segoe UI',9,'bold'),'#194ac5')
label('Connect admin access',('Georgia',21,'bold'))
label('Owner email for approvals and one-time codes')
address=ttk.Entry(box);address.pack(fill='x',ipady=4);address.insert(0,owner)
label('Resend sending key',('Segoe UI',11,'bold'),gap=15)
link('Open Resend API keys','https://resend.com/api-keys')
label('Use the same Resend account as the owner inbox. No custom domain needed.')
key=ttk.Entry(box,show='*');key.pack(fill='x',ipady=4)
label('This sends one test email, then saves these settings as Cloudflare Worker secrets for sparboard-debsoc. No key is saved in this folder.',color='#415779',gap=12)
messages=queue.Queue()
def run(data):
 try:
  p=subprocess.run(['node','connect.mjs'],cwd=base,input=json.dumps(data).encode(),stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,creationflags=subprocess.CREATE_NO_WINDOW,timeout=165)
  messages.put(p.returncode)
 except Exception:messages.put(6)
def check():
 if messages.empty():root.after(250,check);return
 rc=messages.get()
 if rc==0:
  status.config(text='Settings active. Try a request in your browser.',fg='#126142');key.delete(0,'end');webbrowser.open(origin+'/admin');print('Email activated and live status checked.',flush=True);root.after(4000,root.destroy);return
 status.config(text={3:'Resend rejected the delivery check. Check the key and account email.',4:'Cloudflare could not save settings. Check Wrangler login and try again.',5:'Saved, but still waiting for activation. Check the admin page shortly.',8:'Use a Resend API key beginning with re_.',9:'Invalid owner address.'}.get(rc,'Connection failed. Check your network and try again.'),fg='#a62516');button.config(state='normal')
def submit():
 data=dict(key=key.get().strip(),owner=address.get().strip())
 button.config(state='disabled');status.config(text='Checking settings. Please leave this window open...',fg='#194ac5');threading.Thread(target=run,args=(data,),daemon=True).start();check()
button=tk.Button(box,text='Send test email and connect',bg='#194ac5',fg='white',relief='flat',font=('Segoe UI',11,'bold'),pady=8,command=submit);button.pack(fill='x',pady=(12,0))
status=label('Enter credentials here only, never in chat.',color='#415779')
root.update_idletasks();root.geometry('+%d+%d'%(max(0,(root.winfo_screenwidth()-root.winfo_width())//2),max(0,(root.winfo_screenheight()-root.winfo_height())//2-25)))
if '--check' in sys.argv:
 print('Window size:',root.winfo_width(),root.winfo_height(),'screen:',root.winfo_screenwidth(),root.winfo_screenheight());assert key.cget('show')=='*';root.destroy()
else:
 root.lift();root.attributes('-topmost',True);root.after(1400,lambda:root.attributes('-topmost',False));(key if owner else address).focus_set();print('Owner setup window open.',flush=True);root.mainloop()