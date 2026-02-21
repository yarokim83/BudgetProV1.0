import os
import sys
import json
import subprocess

# Ensure pywebview is installed
try:
    import webview
except ImportError:
    print("pywebview is required but not installed.")
    print("Installing pywebview...")
    try:
        subprocess.check_call([sys.executable, "-m", "pip", "install", "pywebview"])
        import webview
    except Exception as e:
        print(f"Failed to install pywebview: {e}")
        print("Please run: pip install pywebview")
        sys.exit(1)

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
CONFIG_FILE = os.path.join(SCRIPT_DIR, "budget_config.json")
HTML_FILE = os.path.join(SCRIPT_DIR, "ui", "index.html")

class BudgetApi:
    def __init__(self):
        self.config = self.load_config()

    def load_config(self):
        if os.path.exists(CONFIG_FILE):
            try:
                with open(CONFIG_FILE, "r", encoding="utf-8") as f:
                    return json.load(f)
            except Exception:
                pass
        return {}

    def save_config(self, config_data):
        try:
            with open(CONFIG_FILE, "w", encoding="utf-8") as f:
                json.dump(config_data, f, ensure_ascii=False, indent=4)
        except Exception as e:
            print(f"Error saving config: {e}")

    def load_all_data(self):
        return self.config
        
    def save_data(self, account_name, budget, exec_val):
        self.config[account_name] = {"budget": str(budget), "exec": str(exec_val)}
        self.save_config(self.config)

def main():
    api = BudgetApi()
    
    # Create webview window
    window = webview.create_window(
        title="BudgetPro V1.0 - Financial Engine",
        url=HTML_FILE,
        js_api=api,
        width=1000,
        height=750,
        resizable=True,
        background_color='#000000'
    )
    
    # Start app
    webview.start(debug=False)

if __name__ == '__main__':
    main()
