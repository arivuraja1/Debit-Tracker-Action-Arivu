import { Version } from '@microsoft/sp-core-library';
import {
  type IPropertyPaneConfiguration,
  PropertyPaneTextField,
  PropertyPaneToggle,
  PropertyPaneSlider
} from '@microsoft/sp-property-pane';
import { BaseClientSideWebPart } from '@microsoft/sp-webpart-base';

import * as strings from 'DebitTrackerWebPartStrings';
import { DebitApp } from './app/App';
import { Store } from './app/store';

export interface IDebitTrackerWebPartProps {
  title: string;
  fillScreen: boolean;
  height: number;
}

// Runs the Debit Tracker inside a SharePoint page or a Teams tab. The screens
// and calculations run in the browser; the data is kept in SharePoint lists
// on this site ("Debit Transactions", "Debit Debts", "Debit Settings"), read
// and written with the person's own SharePoint sign-in.
export default class DebitTrackerWebPart extends BaseClientSideWebPart<IDebitTrackerWebPartProps> {
  private _app: DebitApp | undefined;

  public render(): void {
    this._app?.dispose();
    const teams = this.context.sdks.microsoftTeams !== undefined;
    const store = new Store(this.context.spHttpClient, this.context.pageContext.web.absoluteUrl);
    this._app = new DebitApp(this.domElement, store, {
      title: this.properties.title,
      height: this.properties.fillScreen || teams ? 'fill' : (this.properties.height || 900)
    });
    this._app.start().catch(() => undefined);
  }

  protected onDispose(): void {
    this._app?.dispose();
  }

  protected get dataVersion(): Version {
    return Version.parse('1.0');
  }

  protected getPropertyPaneConfiguration(): IPropertyPaneConfiguration {
    return {
      pages: [{
        header: { description: strings.PropertyPaneDescription },
        groups: [{
          groupName: strings.BasicGroupName,
          groupFields: [
            PropertyPaneTextField('title', { label: strings.TitleFieldLabel }),
            PropertyPaneToggle('fillScreen', { label: strings.FillScreenLabel }),
            PropertyPaneSlider('height', { label: strings.HeightLabel, min: 500, max: 2000, step: 50, disabled: this.properties.fillScreen })
          ]
        }]
      }]
    };
  }
}
